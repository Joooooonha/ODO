import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { getAccessToken, onSessionEnd, startSession, useSession } from '../auth/session';
import { server } from '../test/server';
import { testAccessToken } from '../test/tokens';
import { api, ApiError } from './http';

// 12_Account_spec.md "로그인 상태 (화면 쪽 규칙)", API 명세 "공통"

const refreshOk = (accountId = 42) =>
  http.post('/api/auth/refresh', () => HttpResponse.json({ accessToken: testAccessToken(accountId), expiresIn: 1800 }));
const refreshFail = () =>
  http.post('/api/auth/refresh', () => HttpResponse.json({ code: 'REFRESH_FAILED', message: '' }, { status: 401 }));

async function signedIn() {
  server.use(refreshOk());
  expect(await startSession()).toBe(true);
}

describe('접근 토큰 붙이기', () => {
  it('로그인한 상태면 Authorization 헤더에 접근 토큰을 붙인다', async () => {
    await signedIn();
    let auth: string | null = null;
    server.use(
      http.get('/api/me', ({ request }) => {
        auth = request.headers.get('Authorization');
        return HttpResponse.json({ id: 42, name: '박준하' });
      }),
    );
    expect(await api('/api/me')).toEqual({ id: 42, name: '박준하' });
    expect(auth).toBe(`Bearer ${getAccessToken()}`);
  });

  it('JSON 본문은 Content-Type을 붙여 보낸다', async () => {
    await signedIn();
    let received: { type: string | null; body: unknown } | null = null;
    server.use(
      http.patch('/api/me', async ({ request }) => {
        received = { type: request.headers.get('Content-Type'), body: await request.json() };
        return HttpResponse.json({ id: 42, name: '김서연' });
      }),
    );
    await api('/api/me', { method: 'PATCH', body: { name: '김서연' } });
    expect(received).toEqual({ type: 'application/json', body: { name: '김서연' } });
  });

  it('204 응답은 undefined로 돌려준다', async () => {
    await signedIn();
    server.use(http.delete('/api/notifications/1', () => new HttpResponse(null, { status: 204 })));
    expect(await api('/api/notifications/1', { method: 'DELETE' })).toBeUndefined();
  });
});

describe('401을 받으면 갱신 한 번 뒤 다시 보내기', () => {
  it('갱신에 성공하면 새 접근 토큰으로 원래 요청을 다시 보낸다', async () => {
    await signedIn();
    const oldToken = getAccessToken();
    const seen: (string | null)[] = [];
    server.use(
      // 처음 토큰과 다른 토큰을 준다(만료 시각을 바꿔서)
      http.post('/api/auth/refresh', () =>
        HttpResponse.json({ accessToken: testAccessToken(42, 1797), expiresIn: 1800 }),
      ),
      http.get('/api/teams', ({ request }) => {
        const auth = request.headers.get('Authorization');
        seen.push(auth);
        if (auth === `Bearer ${oldToken}`) return HttpResponse.json({ code: 'UNAUTHENTICATED' }, { status: 401 });
        return HttpResponse.json([{ id: 7, name: '블랙홀', myRole: 'LEADER' }]);
      }),
    );
    expect(await api('/api/teams')).toEqual([{ id: 7, name: '블랙홀', myRole: 'LEADER' }]);
    expect(seen).toHaveLength(2);
    expect(seen[1]).not.toBe(seen[0]);
  });

  it('여러 요청이 동시에 401을 받으면 갱신은 한 번만 부르고 모두 다시 보낸다', async () => {
    await signedIn();
    const oldToken = getAccessToken();
    let refreshCalls = 0;
    server.use(
      http.post('/api/auth/refresh', async () => {
        refreshCalls += 1;
        await new Promise((r) => setTimeout(r, 20));
        return HttpResponse.json({ accessToken: testAccessToken(42, 1799), expiresIn: 1800 });
      }),
      http.get('/api/items/:id', ({ request, params }) =>
        request.headers.get('Authorization') === `Bearer ${oldToken}`
          ? HttpResponse.json({ code: 'UNAUTHENTICATED' }, { status: 401 })
          : HttpResponse.json({ id: Number(params.id) }),
      ),
    );
    const results = await Promise.all([api('/api/items/1'), api('/api/items/2'), api('/api/items/3')]);
    expect(results).toEqual([{ id: 1 }, { id: 2 }, { id: 3 }]);
    expect(refreshCalls).toBe(1);
  });

  it('갱신도 실패하면 오류로 끝내고 로그인 만료를 알린다', async () => {
    await signedIn();
    const ended: string[] = [];
    onSessionEnd((reason) => ended.push(reason));
    server.use(
      refreshFail(),
      http.get('/api/teams', () => HttpResponse.json({ code: 'UNAUTHENTICATED' }, { status: 401 })),
    );

    const error = await api('/api/teams').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(401);
    expect(ended).toEqual(['expired']);
    expect(getAccessToken()).toBeNull();
    expect(useSession.getState().status).toBe('anonymous');
  });

  it('다시 보낸 요청도 401이면 갱신을 또 부르지 않고 로그인 만료로 끝낸다', async () => {
    await signedIn();
    let refreshCalls = 0;
    let teamCalls = 0;
    server.use(
      http.post('/api/auth/refresh', () => {
        refreshCalls += 1;
        return HttpResponse.json({ accessToken: testAccessToken(42, 1798), expiresIn: 1800 });
      }),
      http.get('/api/teams', () => {
        teamCalls += 1;
        return HttpResponse.json({ code: 'UNAUTHENTICATED' }, { status: 401 });
      }),
    );
    const ended: string[] = [];
    onSessionEnd((reason) => ended.push(reason));
    await expect(api('/api/teams')).rejects.toBeInstanceOf(ApiError);
    expect(refreshCalls).toBe(1);
    expect(teamCalls).toBe(2);
    expect(ended).toEqual(['expired']);
  });

  it('갱신이 503이면 로그인 상태를 두고, 원래 요청은 503 SERVER_BUSY 오류로 끝낸다(PR 22 리뷰)', async () => {
    await signedIn();
    const ended: string[] = [];
    onSessionEnd((reason) => ended.push(reason));
    server.use(
      http.post('/api/auth/refresh', () => HttpResponse.json({ code: 'SERVER_BUSY' }, { status: 503 })),
      http.get('/api/teams', () => HttpResponse.json({ code: 'UNAUTHENTICATED' }, { status: 401 })),
    );

    const error = (await api('/api/teams').catch((e: unknown) => e)) as ApiError;
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ kind: 'http', status: 503, code: 'SERVER_BUSY' });
    expect(ended).toEqual([]);
    expect(useSession.getState().status).toBe('authenticated');
    expect(getAccessToken()).not.toBeNull();
  });

  it('로그인 전(앱을 열기 전)에 받은 401은 갱신하지 않고 그대로 오류다', async () => {
    let refreshCalls = 0;
    server.use(
      http.post('/api/auth/refresh', () => {
        refreshCalls += 1;
        return HttpResponse.json({ code: 'REFRESH_FAILED' }, { status: 401 });
      }),
      http.get('/api/teams', () => HttpResponse.json({ code: 'UNAUTHENTICATED' }, { status: 401 })),
    );
    await expect(api('/api/teams')).rejects.toMatchObject({ status: 401 });
    expect(refreshCalls).toBe(0);
  });
});

describe('오류 나누기', () => {
  it('오류 본문의 code와 상태를 ApiError에 담는다', async () => {
    await signedIn();
    server.use(
      http.get('/api/teams/9', () => HttpResponse.json({ code: 'TEAM_NOT_FOUND', message: 'x' }, { status: 404 })),
    );
    const error = (await api('/api/teams/9').catch((e: unknown) => e)) as ApiError;
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ kind: 'http', status: 404, code: 'TEAM_NOT_FOUND' });
  });

  it('본문이 JSON이 아니면 code는 null이다', async () => {
    await signedIn();
    server.use(http.get('/api/teams', () => new HttpResponse('<html>bad gateway</html>', { status: 502 })));
    const error = (await api('/api/teams').catch((e: unknown) => e)) as ApiError;
    expect(error).toMatchObject({ kind: 'http', status: 502, code: null });
  });

  it('서버에 닿지 못하면 kind가 network다', async () => {
    await signedIn();
    server.use(http.get('/api/teams', () => HttpResponse.error()));
    const error = (await api('/api/teams').catch((e: unknown) => e)) as ApiError;
    expect(error).toMatchObject({ kind: 'network', status: null, code: null });
  });
});
