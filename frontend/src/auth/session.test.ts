import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { server } from '../test/server';
import { testAccessToken } from '../test/tokens';
import {
  getAccessToken,
  logout,
  onSessionEnd,
  refreshAccessToken,
  retryStartSession,
  startSession,
  useSession,
} from './session';

// 12_Account_spec.md "로그인 상태 (화면 쪽 규칙)", "내 정보"의 로그아웃, 설계의 "브라우저 저장 위치"

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** 코드가 이 주소로 fetch를 부를 때 넘긴 credentials */
function credentialsOf(fetchSpy: MockInstance<typeof fetch>, path: string): RequestCredentials | undefined {
  const call = fetchSpy.mock.calls.find(([input]) =>
    String(input instanceof Request ? input.url : input).endsWith(path),
  );
  if (!call) throw new Error(`${path}를 부르지 않았다`);
  const [input, init] = call;
  return init?.credentials ?? (input instanceof Request ? input.credentials : undefined);
}

describe('앱을 열 때 갱신', () => {
  it('갱신에 성공하면 로그인 상태가 되고, 계정 ID는 접근 토큰의 sub에서 읽는다', async () => {
    server.use(
      http.post('/api/auth/refresh', () => HttpResponse.json({ accessToken: testAccessToken(42), expiresIn: 1800 })),
    );
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    expect(useSession.getState().status).toBe('unknown');
    expect(await startSession()).toBe(true);
    expect(useSession.getState()).toMatchObject({ status: 'authenticated', accountId: 42 });
    expect(getAccessToken()).not.toBeNull();
    // 갱신 토큰 쿠키(ODO_RT)를 함께 보낸다. MSW는 받은 요청의 credentials를 지키지 않아 fetch에 넘긴 값을 본다
    expect(credentialsOf(fetchSpy, '/api/auth/refresh')).toBe('include');
  });

  it('갱신에 실패하면 로그인하지 않은 상태가 된다', async () => {
    server.use(http.post('/api/auth/refresh', () => HttpResponse.json({ code: 'REFRESH_FAILED' }, { status: 401 })));
    expect(await startSession()).toBe(false);
    expect(useSession.getState()).toMatchObject({ status: 'anonymous', accountId: null });
    expect(getAccessToken()).toBeNull();
  });

  it('서버에 닿지 못하면 로그인 화면이 아니라 "불러오지 못함" 상태로 끝낸다(빈 바탕에 멈추지 않는다)', async () => {
    server.use(http.post('/api/auth/refresh', () => HttpResponse.error()));
    expect(await startSession()).toBe(false);
    expect(useSession.getState().status).toBe('unavailable');
    expect(useSession.getState().startError).toMatchObject({ kind: 'network' });
  });

  it('서버가 처리하지 못하면(503 SERVER_BUSY) "불러오지 못함" 상태로 끝내고 원인을 담는다', async () => {
    server.use(http.post('/api/auth/refresh', () => HttpResponse.json({ code: 'SERVER_BUSY' }, { status: 503 })));
    expect(await startSession()).toBe(false);
    expect(useSession.getState().status).toBe('unavailable');
    expect(useSession.getState().startError).toMatchObject({ kind: 'http', status: 503, code: 'SERVER_BUSY' });
    expect(getAccessToken()).toBeNull();
  });

  it('"불러오지 못함" 뒤 다시 불러오면 갱신을 다시 부른다', async () => {
    let calls = 0;
    server.use(
      http.post('/api/auth/refresh', () => {
        calls += 1;
        return calls === 1
          ? HttpResponse.json({ code: 'SERVER_BUSY' }, { status: 503 })
          : HttpResponse.json({ accessToken: testAccessToken(42), expiresIn: 1800 });
      }),
    );
    expect(await startSession()).toBe(false);
    expect(await retryStartSession()).toBe(true);
    expect(calls).toBe(2);
    expect(useSession.getState()).toMatchObject({ status: 'authenticated', accountId: 42, startError: null });
  });

  it('여러 번 불러도 갱신은 한 번만 부른다', async () => {
    let calls = 0;
    server.use(
      http.post('/api/auth/refresh', () => {
        calls += 1;
        return HttpResponse.json({ accessToken: testAccessToken(42), expiresIn: 1800 });
      }),
    );
    await Promise.all([startSession(), startSession(), startSession()]);
    await startSession();
    expect(calls).toBe(1);
  });

  it('접근 토큰은 메모리에만 두고 localStorage, sessionStorage, 쿠키에 쓰지 않는다', async () => {
    const token = testAccessToken(42);
    server.use(http.post('/api/auth/refresh', () => HttpResponse.json({ accessToken: token, expiresIn: 1800 })));
    await startSession();
    const stored = [
      ...Object.keys(localStorage).map((k) => localStorage.getItem(k)),
      ...Object.keys(sessionStorage).map((k) => sessionStorage.getItem(k)),
      document.cookie,
    ].join('\n');
    expect(stored).not.toContain(token);
  });
});

describe('만료 전 미리 갱신', () => {
  it('접근 토큰 만료 1분 전에 갱신을 다시 부른다', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    let calls = 0;
    server.use(
      http.post('/api/auth/refresh', () => {
        calls += 1;
        return HttpResponse.json({ accessToken: testAccessToken(42, 1800 - calls), expiresIn: 1800 });
      }),
    );
    await startSession();
    expect(calls).toBe(1);

    await vi.advanceTimersByTimeAsync((1800 - 60) * 1000 - 1);
    expect(calls).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls).toBe(2);
    // 미리 갱신한 뒤에도 다음 만료 1분 전에 다시 부른다
    await vi.advanceTimersByTimeAsync((1800 - 60) * 1000);
    expect(calls).toBe(3);
  });
});

describe('미리 갱신이 서버 오류나 연결 실패일 때(PR 22 리뷰)', () => {
  it.each([
    ['503 SERVER_BUSY', () => HttpResponse.json({ code: 'SERVER_BUSY' }, { status: 503 })],
    ['502(HTML 본문)', () => new HttpResponse('<html>bad gateway</html>', { status: 502 })],
  ])('%s이면 로그인 상태를 두고 3초 뒤 다시 시도하고, 그것도 실패하면 30초 뒤 다시 시도한다', async (_, failure) => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    let calls = 0;
    server.use(
      http.post('/api/auth/refresh', () => {
        calls += 1;
        if (calls === 2 || calls === 3) return failure();
        return HttpResponse.json({ accessToken: testAccessToken(42, 1800 - calls), expiresIn: 1800 });
      }),
    );
    await startSession();
    const ended: string[] = [];
    onSessionEnd((reason) => ended.push(reason));

    // 만료 1분 전: 미리 갱신이 실패한다
    await vi.advanceTimersByTimeAsync((1800 - 60) * 1000);
    expect(calls).toBe(2);
    expect(useSession.getState()).toMatchObject({ status: 'authenticated', accountId: 42 });
    expect(getAccessToken()).not.toBeNull();
    expect(ended).toEqual([]);

    // 첫 재시도는 3초 뒤(서버의 유예 10초 안). 이것도 실패한다
    await vi.advanceTimersByTimeAsync(3_000 - 1);
    expect(calls).toBe(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls).toBe(3);
    expect(useSession.getState().status).toBe('authenticated');

    // 그다음 재시도는 30초 뒤
    await vi.advanceTimersByTimeAsync(30_000 - 1);
    expect(calls).toBe(3);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls).toBe(4);
    expect(useSession.getState().status).toBe('authenticated');
    expect(ended).toEqual([]);
  });

  it('갱신 토큰을 바꾼 뒤 응답만 유실돼도, 서버의 유예 10초 안에 다시 시도해 로그인 상태를 지킨다', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    // 서버 흉내: 갱신 토큰을 바꾼 시각을 기억하고, 그 뒤 10초가 지나 옛 토큰이 오면 도난으로 보고 401을 준다(동시 갱신, 도난 탐지)
    let calls = 0;
    let rotatedAt: number | null = null;
    server.use(
      http.post('/api/auth/refresh', () => {
        calls += 1;
        if (calls === 2) {
          rotatedAt = Date.now();
          return HttpResponse.error();
        }
        if (rotatedAt !== null && Date.now() - rotatedAt > 10_000) {
          return HttpResponse.json({ code: 'REFRESH_FAILED' }, { status: 401 });
        }
        return HttpResponse.json({ accessToken: testAccessToken(42, 1800 - calls), expiresIn: 1800 });
      }),
    );
    await startSession();
    const ended: string[] = [];
    onSessionEnd((reason) => ended.push(reason));

    // 만료 1분 전: 서버는 토큰을 바꿨지만 응답이 끊긴다
    await vi.advanceTimersByTimeAsync((1800 - 60) * 1000);
    expect(calls).toBe(2);

    // 다시 시도가 유예 10초 안에 닿아 정상으로 갱신된다
    await vi.advanceTimersByTimeAsync(10_000);
    expect(calls).toBe(3);
    expect(useSession.getState()).toMatchObject({ status: 'authenticated', accountId: 42 });
    expect(ended).toEqual([]);
  });

  it('갱신에 성공하면 다음 실패의 첫 재시도는 다시 3초 뒤다', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    let calls = 0;
    server.use(
      http.post('/api/auth/refresh', () => {
        calls += 1;
        // 2번째와 3번째(30초 간격까지 간 뒤)는 실패, 4번째는 성공, 5번째는 다시 실패
        if (calls === 2 || calls === 3 || calls === 5)
          return HttpResponse.json({ code: 'SERVER_BUSY' }, { status: 503 });
        return HttpResponse.json({ accessToken: testAccessToken(42, 1800 - calls), expiresIn: 1800 });
      }),
    );
    await startSession();

    await vi.advanceTimersByTimeAsync((1800 - 60) * 1000); // 2번째: 실패
    await vi.advanceTimersByTimeAsync(3_000); // 3번째: 실패
    await vi.advanceTimersByTimeAsync(30_000); // 4번째: 성공
    expect(calls).toBe(4);

    await vi.advanceTimersByTimeAsync((1800 - 60) * 1000); // 5번째: 실패
    expect(calls).toBe(5);
    await vi.advanceTimersByTimeAsync(3_000 - 1);
    expect(calls).toBe(5);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls).toBe(6);
    expect(useSession.getState().status).toBe('authenticated');
  });
});

describe('갱신 실패와 로그아웃', () => {
  it('쓰던 도중 갱신에 실패하면 로그인 만료를 알린다', async () => {
    server.use(
      http.post('/api/auth/refresh', () => HttpResponse.json({ accessToken: testAccessToken(42), expiresIn: 1800 })),
    );
    await startSession();
    const ended: string[] = [];
    onSessionEnd((reason) => ended.push(reason));

    server.use(http.post('/api/auth/refresh', () => HttpResponse.json({ code: 'REFRESH_FAILED' }, { status: 401 })));
    expect(await refreshAccessToken()).toBe(false);
    expect(ended).toEqual(['expired']);
    expect(useSession.getState().status).toBe('anonymous');
  });

  it('로그아웃하면 쿠키를 실어 로그아웃 API를 부르고, 토큰을 비우고, 끝났음을 알린다', async () => {
    server.use(
      http.post('/api/auth/refresh', () => HttpResponse.json({ accessToken: testAccessToken(42), expiresIn: 1800 })),
    );
    await startSession();
    const ended: string[] = [];
    onSessionEnd((reason) => ended.push(reason));
    let logoutCalls = 0;
    server.use(
      http.post('/api/auth/logout', () => {
        logoutCalls += 1;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    await logout();
    expect(logoutCalls).toBe(1);
    expect(credentialsOf(fetchSpy, '/api/auth/logout')).toBe('include');
    expect(getAccessToken()).toBeNull();
    expect(useSession.getState()).toMatchObject({ status: 'anonymous', accountId: null });
    expect(ended).toEqual(['logout']);
  });

  it('로그아웃 API가 실패해도 이 기기에서는 로그아웃한다', async () => {
    server.use(
      http.post('/api/auth/refresh', () => HttpResponse.json({ accessToken: testAccessToken(42), expiresIn: 1800 })),
    );
    await startSession();
    server.use(http.post('/api/auth/logout', () => HttpResponse.error()));
    await logout();
    expect(getAccessToken()).toBeNull();
    expect(useSession.getState().status).toBe('anonymous');
  });

  it('로그아웃 뒤에는 미리 갱신을 부르지 않는다', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    let calls = 0;
    server.use(
      http.post('/api/auth/refresh', () => {
        calls += 1;
        return HttpResponse.json({ accessToken: testAccessToken(42), expiresIn: 1800 });
      }),
      http.post('/api/auth/logout', () => new HttpResponse(null, { status: 204 })),
    );
    await startSession();
    await logout();
    await vi.advanceTimersByTimeAsync(1800 * 1000);
    expect(calls).toBe(1);
  });
});
