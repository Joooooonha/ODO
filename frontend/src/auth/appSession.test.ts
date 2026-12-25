import { waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiError } from '../test/apiError';
import { holdSet, native, resetNative } from '../test/nativePlugins';
import { server } from '../test/server';
import { testAccessToken } from '../test/tokens';
import {
  expireSession,
  getAccessToken,
  logout,
  onSessionEnd,
  refreshSession,
  startSession,
  useSession,
} from './session';

// 15_MobileApp_spec.md "앱의 토큰 보관", "앱의 갱신", "앱의 로그아웃"

vi.mock('@aparajita/capacitor-secure-storage', async () =>
  (await import('../test/nativePlugins')).secureStorageModule(),
);
vi.mock('@capacitor/browser', async () => (await import('../test/nativePlugins')).browserModule());
vi.mock('@capacitor/app', async () => (await import('../test/nativePlugins')).appModule());
vi.mock('@capacitor/core', async (importOriginal) =>
  (await import('../test/nativePlugins')).coreModule(await importOriginal()),
);

const url = (path: string) => `https://odostudio.site${path}`;

let requests: { path: string; body: unknown }[] = [];

function on(path: string, respond: () => Response | Promise<Response>) {
  server.use(
    http.post(url(path), async ({ request }) => {
      requests.push({ path, body: await request.json() });
      return respond();
    }),
  );
}

const REFRESH = '/api/auth/app/refresh';
const LOGOUT = '/api/auth/app/logout';

const refreshed = (refreshToken: string | null = 'refresh-new') =>
  HttpResponse.json({ accessToken: testAccessToken(42), expiresIn: 1800, refreshToken });
const noContent = () => new HttpResponse(null, { status: 204 });

const saved = () => native.store.get('refreshToken');
const status = () => useSession.getState().status;

/** 응답을 release를 부를 때까지 멈춘다 */
function gate() {
  let release!: () => void;
  const opened = new Promise<void>((resolve) => (release = resolve));
  return { opened, release };
}

beforeEach(() => {
  vi.stubGlobal('__NATIVE_APP__', true);
  resetNative();
  requests = [];
  native.store.set('refreshToken', 'refresh-old');
  on(REFRESH, () => refreshed());
  on(LOGOUT, noContent);
});

async function signIn() {
  expect(await startSession()).toBe(true);
  requests = [];
}

describe('앱을 열 때', () => {
  it('저장한 토큰이 없으면 요청 없이 로그인하지 않은 상태다', async () => {
    native.store.clear();
    expect(await startSession()).toBe(false);
    expect(status()).toBe('anonymous');
    expect(requests).toEqual([]);
  });

  it('저장한 토큰으로 갱신하고, 새 토큰을 저장한 뒤에 로그인 상태가 된다', async () => {
    const release = holdSet('refreshToken');
    const started = startSession();
    await waitFor(() => expect(native.sets.map((set) => set.data)).toEqual(['refresh-new']));
    expect(status()).toBe('unknown');

    release();
    expect(await started).toBe(true);
    expect(status()).toBe('authenticated');
    expect(useSession.getState().accountId).toBe(42);
    expect(saved()).toBe('refresh-new');
    expect(requests).toEqual([{ path: REFRESH, body: { refreshToken: 'refresh-old' } }]);
  });

  it('응답의 refreshToken이 null이면 가진 토큰을 그대로 둔다', async () => {
    on(REFRESH, () => refreshed(null));
    expect(await startSession()).toBe(true);
    expect(status()).toBe('authenticated');
    expect(saved()).toBe('refresh-old');
  });

  it('401이면 저장한 토큰을 지우고 로그인하지 않은 상태가 된다', async () => {
    on(REFRESH, () => apiError('REFRESH_FAILED', 401));
    expect(await startSession()).toBe(false);
    expect(status()).toBe('anonymous');
    await waitFor(() => expect(saved()).toBeUndefined());
  });

  it.each([
    { name: '서버 오류', respond: () => apiError('SERVER_BUSY', 503) },
    { name: '연결 실패', respond: () => HttpResponse.error() },
  ])('$name 때는 토큰을 두고 확인하지 못한 상태가 된다', async ({ respond }) => {
    on(REFRESH, respond);
    expect(await startSession()).toBe(false);
    expect(status()).toBe('unavailable');
    expect(requests).toHaveLength(1);
    expect(saved()).toBe('refresh-old');
  });

  it('새 토큰을 저장하지 못하면 로그인 상태가 되지 않고 옛 토큰이 남는다', async () => {
    native.fail.set = ['refreshToken'];
    expect(await startSession()).toBe(false);
    expect(status()).toBe('unavailable');
    expect(getAccessToken()).toBeNull();
    expect(native.sets.map((set) => set.data)).toContain('refresh-new');
    expect(saved()).toBe('refresh-old');
  });

  // 여기서 unavailable로 두면, 계속 읽히지 않는 기기는 다시 로그인할 길이 없다
  it('저장소를 읽지 못하면 지우지 않고 로그인하지 않은 상태가 된다', async () => {
    native.fail.get = true;
    expect(await startSession()).toBe(false);
    expect(status()).toBe('anonymous');
    expect(requests).toEqual([]);
    expect(saved()).toBe('refresh-old');
  });
});

describe('쓰는 도중', () => {
  it('갱신이 401이면 저장한 토큰을 지우고 만료를 알린다', async () => {
    await signIn();
    const ended = vi.fn();
    onSessionEnd(ended);
    on(REFRESH, () => apiError('REFRESH_FAILED', 401));
    expect(await refreshSession()).toEqual({ kind: 'rejected' });
    expect(ended).toHaveBeenCalledWith('expired');
    expect(status()).toBe('anonymous');
    await waitFor(() => expect(saved()).toBeUndefined());
  });

  it('저장소를 읽지 못해도 로그인과 저장한 토큰을 유지한다', async () => {
    await signIn();
    const ended = vi.fn();
    onSessionEnd(ended);
    native.fail.get = true;
    expect(await refreshSession()).toMatchObject({ kind: 'unavailable' });
    expect(status()).toBe('authenticated');
    expect(ended).not.toHaveBeenCalled();
    // 토큰을 지웠다면 가짜 저장소의 비동기 처리 뒤에 드러난다
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(saved()).toBe('refresh-new');
  });

  it('로그인이 만료로 끝나면 저장한 토큰도 지운다', async () => {
    await signIn();
    expireSession();
    expect(status()).toBe('anonymous');
    await waitFor(() => expect(saved()).toBeUndefined());
  });
});

describe('로그아웃', () => {
  it('토큰을 본문으로 보내고, 응답을 기다리는 동안 이미 저장한 토큰을 지워 둔다', async () => {
    await signIn();
    const response = gate();
    on(LOGOUT, async () => {
      await response.opened;
      return noContent();
    });
    const done = logout();
    await waitFor(() => expect(requests).toHaveLength(1));
    expect(requests[0]).toMatchObject({ path: LOGOUT, body: { refreshToken: 'refresh-new' } });
    expect(saved()).toBeUndefined();

    response.release();
    await done;
    expect(status()).toBe('anonymous');
  });

  it('서버에 닿지 못해도 저장한 토큰을 지운다', async () => {
    await signIn();
    on(LOGOUT, () => HttpResponse.error());
    await logout();
    expect(requests).toHaveLength(1);
    expect(saved()).toBeUndefined();
    expect(status()).toBe('anonymous');
  });

  it('갱신 응답이 로그아웃 뒤에 와도 토큰을 저장하거나 다시 로그인하지 않는다', async () => {
    await signIn();
    const response = gate();
    on(REFRESH, async () => {
      await response.opened;
      return refreshed('refresh-late');
    });
    const refreshing = refreshSession();
    await waitFor(() => expect(requests).toHaveLength(1));
    await logout();
    response.release();
    await refreshing;

    expect(saved()).toBeUndefined();
    expect(status()).toBe('anonymous');
    expect(getAccessToken()).toBeNull();
  });
});

describe('토큰을 두는 곳', () => {
  it('갱신 토큰은 이 기기에만 남는 설정으로 보안 저장소에 두고, 접근 토큰은 어디에도 저장하지 않는다', async () => {
    await signIn();
    expect(native.sets).toHaveLength(1);
    expect(native.sets[0]).toMatchObject({ key: 'refreshToken', data: 'refresh-new', access: 3 });
    expect(native.sets[0]!.sync).not.toBe(true);

    const webStorage = JSON.stringify([{ ...localStorage }, { ...sessionStorage }]);
    for (const token of ['refresh-new', getAccessToken()!]) expect(webStorage).not.toContain(token);
    expect(JSON.stringify([...native.store])).not.toContain(getAccessToken()!);
  });

  it('앱의 갱신과 로그아웃 요청에는 쿠키를 싣지 않는다', async () => {
    // MSW의 처리기는 credentials를 그대로 받지 못해, fetch에 넘긴 값을 본다
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    await startSession();
    await logout();
    const sent = fetchSpy.mock.calls.map(([input, init]) => new Request(input, init));
    fetchSpy.mockRestore();
    expect(sent.map((request) => request.url)).toEqual([url(REFRESH), url(LOGOUT)]);
    for (const request of sent) expect(request.credentials).not.toBe('include');
  });
});

// iOS의 Keychain은 앱을 지워도 남을 수 있다
describe('새로 설치한 뒤 처음 열 때', () => {
  const MARK = 'odo.app.installed';

  beforeEach(() => {
    resetNative('ios');
    native.store.set('refreshToken', 'refresh-old');
    native.store.set('pendingLogin', { verifier: 'v'.repeat(43), next: '/' });
  });

  it('iOS에서는 남아 있던 토큰과 verifier를 지우고 요청 없이 로그인하지 않은 상태다', async () => {
    expect(await startSession()).toBe(false);
    expect(status()).toBe('anonymous');
    expect(requests).toEqual([]);
    expect([...native.store.keys()]).toEqual([]);
    expect(localStorage.getItem(MARK)).toBe('1');
  });

  it('iOS에서 남은 값을 지우지 못하면 토큰을 쓰지 않고, 다음에 열 때 다시 지운다', async () => {
    native.fail.remove = true;
    expect(await startSession()).toBe(false);
    expect(status()).toBe('anonymous');
    expect(requests).toEqual([]);
    expect(localStorage.getItem(MARK)).toBeNull();
  });

  it('iOS에서 한 번 연 적이 있으면 토큰을 그대로 쓴다', async () => {
    localStorage.setItem(MARK, '1');
    expect(await startSession()).toBe(true);
    expect(requests[0]).toMatchObject({ body: { refreshToken: 'refresh-old' } });
    expect(native.store.has('pendingLogin')).toBe(true);
  });

  it('Android에서는 표시가 없어도 토큰을 지우지 않는다', async () => {
    native.platform = 'android';
    expect(await startSession()).toBe(true);
    expect(requests[0]).toMatchObject({ body: { refreshToken: 'refresh-old' } });
  });
});
