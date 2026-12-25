/// <reference types="node" />
import { createHash } from 'node:crypto';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiError } from '../test/apiError';
import { emitAppUrl, emitBrowserFinished, listening, native, resetNative } from '../test/nativePlugins';
import { openApp } from '../test/openApp';
import { server } from '../test/server';
import { testAccessToken } from '../test/tokens';
import { getAccessToken, resetSession } from './session';

// 15_MobileApp_spec.md "로그인 흐름", "로그인 창과 앱으로 돌아오기", "코드를 토큰으로 바꾸기"

vi.mock('@aparajita/capacitor-secure-storage', async () =>
  (await import('../test/nativePlugins')).secureStorageModule(),
);
vi.mock('@capacitor/browser', async () => (await import('../test/nativePlugins')).browserModule());
vi.mock('@capacitor/app', async () => (await import('../test/nativePlugins')).appModule());
vi.mock('@capacitor/core', async (importOriginal) =>
  (await import('../test/nativePlugins')).coreModule(await importOriginal()),
);

const APP_SERVER = 'https://odostudio.site';
const url = (path: string) => `${APP_SERVER}${path}`;
const NEXT = '/teams/new';
const LOGIN_PATH = `/login?next=${encodeURIComponent(NEXT)}`;
const RETURN_URL = 'site.odostudio.app://login?code=code-1';
const SAVED_VERIFIER = 'v'.repeat(43);
const REJECTED = '로그인하지 못했어요. 다시 시도해 주세요';
const OFFLINE = '인터넷 연결을 확인하고 다시 시도해 주세요';

type Pending = { verifier: string; next: string };
const pending = () => native.store.get('pendingLogin') as Pending | undefined;

/** 코드를 토큰으로 바꾼 요청 */
let exchanges: { code: string; verifier: string }[] = [];

const tokens = (newAccount = false) =>
  HttpResponse.json({ accessToken: testAccessToken(42), expiresIn: 1800, refreshToken: 'refresh-1', newAccount });

function onExchange(respond: () => Response | Promise<Response> = () => tokens()) {
  server.use(
    http.post(url('/api/auth/app/token'), async ({ request }) => {
      exchanges.push((await request.json()) as { code: string; verifier: string });
      return respond();
    }),
  );
}

/** 응답을 release를 부를 때까지 멈춘다 */
function gate() {
  let release!: () => void;
  const opened = new Promise<void>((resolve) => (release = resolve));
  return { opened, release };
}

// 뒤따라 관찰할 일이 없는 "일어나지 않음"을 확인하기 전에, 가짜 플러그인의 비동기 처리를 흘려보낸다
const flush = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));

beforeEach(() => {
  vi.stubGlobal('__NATIVE_APP__', true);
  resetNative();
  exchanges = [];
  const get = (path: string, body: Parameters<typeof HttpResponse.json>[0]) =>
    http.get(url(path), () => HttpResponse.json(body));
  server.use(
    get('/api/teams', []),
    get('/api/me', { id: 42, name: '박준하' }),
    get('/api/notifications', { items: [], nextCursor: null }),
    get('/api/notifications/unseen', { hasNew: false }),
    http.put(url('/api/notifications/opened'), () => new HttpResponse(null, { status: 204 })),
    http.get(
      url('/api/notifications/stream'),
      () => new HttpResponse('retry: 600000\n\n', { headers: { 'Content-Type': 'text/event-stream' } }),
    ),
  );
  onExchange();
});

const loginButton = () => screen.findByRole('button', { name: '카카오 로그인' });

async function openLogin(path = LOGIN_PATH) {
  const app = openApp(path);
  return { ...app, button: await loginButton() };
}

/** Android에서 버튼을 눌러 로그인 창이 뜬 상태까지 간다 */
async function startLogin(path = LOGIN_PATH) {
  const app = await openLogin(path);
  fireEvent.click(app.button);
  await waitFor(() => expect(native.opened).toHaveLength(1));
  await waitFor(() => expect(listening('appUrlOpen')).toBe(true));
  return app;
}

const comeBack = (returnUrl = RETURN_URL) => act(async () => void emitAppUrl(returnUrl));

async function expectSignedIn(router: ReturnType<typeof openApp>['router'], testId: string, pathname: string) {
  expect(await screen.findByTestId(testId)).toBeInTheDocument();
  expect(router.state.location.pathname).toBe(pathname);
  expect(getAccessToken()).not.toBeNull();
}

function expectLoginScreen(router: ReturnType<typeof openApp>['router']) {
  expect(screen.getByTestId('screen-login')).toBeInTheDocument();
  expect(router.state.location.pathname).toBe('/login');
  expect(getAccessToken()).toBeNull();
}

describe('앱 로그인: 로그인 창 열기', () => {
  it('카카오 로그인 주소를 client=app과 verifier의 challenge만 붙여 연다', async () => {
    await startLogin();
    const opened = new URL(native.opened[0]!.url);
    expect(`${opened.origin}${opened.pathname}`).toBe(url('/oauth2/authorization/kakao'));
    expect([...opened.searchParams.keys()].sort()).toEqual(['challenge', 'client']);
    expect(opened.searchParams.get('client')).toBe('app');

    const { verifier, next } = pending()!;
    expect(verifier).toMatch(/^[A-Za-z0-9\-._~]{43,128}$/);
    expect(next).toBe(NEXT);
    const challenge = opened.searchParams.get('challenge');
    expect(challenge).toHaveLength(43);
    expect(challenge).toBe(createHash('sha256').update(verifier).digest('base64url'));
  });

  it('창을 띄우기 전에 verifier를 저장한다', async () => {
    await startLogin();
    expect(native.opened[0]!.pendingLogin).toEqual(pending());
    expect(native.opened[0]!.pendingLogin).toBeDefined();
  });

  it('창이 떠 있는 동안은 진행 중이 아니고, 다시 누르면 새 verifier로 바뀐다', async () => {
    const { router, button } = await startLogin();
    const first = pending()!.verifier;
    expect(button).not.toHaveAttribute('aria-busy', 'true');

    fireEvent.click(button);
    await waitFor(() => expect(native.opened).toHaveLength(2));
    const second = pending()!.verifier;
    expect(second).not.toBe(first);
    expect(native.opened[1]!.url).not.toBe(native.opened[0]!.url);

    await comeBack();
    await expectSignedIn(router, 'screen-team-new', NEXT);
    expect(exchanges.map((exchange) => exchange.verifier)).toEqual([second]);
  });
});

describe('앱 로그인: 앱으로 돌아온 뒤', () => {
  it('코드와 verifier를 보내 로그인하고 next로 간다', async () => {
    const { router } = await startLogin();
    const { verifier } = pending()!;
    // MSW의 처리기는 credentials를 그대로 받지 못해, fetch에 넘긴 값을 본다
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    await comeBack();

    await expectSignedIn(router, 'screen-team-new', NEXT);
    const sent = fetchSpy.mock.calls
      .map(([input, init]) => new Request(input, init))
      .find((request) => request.url === url('/api/auth/app/token'));
    fetchSpy.mockRestore();
    expect(sent).toBeDefined();
    expect(sent!.credentials).not.toBe('include');
    expect(exchanges).toEqual([{ code: 'code-1', verifier }]);
    expect(native.closeCount).toBeGreaterThan(0);
    expect(native.store.get('refreshToken')).toBe('refresh-1');
    expect(pending()).toBeUndefined();
  });

  it('토큰과 verifier는 이 기기에만 남는 보안 저장소에 두고, 웹 저장소에 남기지 않는다', async () => {
    const { router } = await startLogin();
    const { verifier } = pending()!;
    await comeBack();
    await expectSignedIn(router, 'screen-team-new', NEXT);

    expect(native.sets.map((set) => set.key)).toEqual(expect.arrayContaining(['pendingLogin', 'refreshToken']));
    for (const set of native.sets) {
      expect(set.access, set.key).toBe(3);
      expect(set.sync, set.key).not.toBe(true);
    }
    const webStorage = JSON.stringify([{ ...localStorage }, { ...sessionStorage }]);
    for (const secret of [verifier, 'refresh-1', getAccessToken()!]) expect(webStorage).not.toContain(secret);
    expect(JSON.stringify([...native.store])).not.toContain(getAccessToken()!);
  });

  it('로그인 창 닫기가 실패해도 로그인된다', async () => {
    const { router } = await startLogin();
    native.fail.close = true;
    await comeBack();
    await expectSignedIn(router, 'screen-team-new', NEXT);
  });

  it.each([NEXT, '/'])('새로 가입했으면 next(%s)를 가지고 이름 확인 화면으로 간다', async (next) => {
    onExchange(() => tokens(true));
    const { router } = await startLogin(`/login?next=${encodeURIComponent(next)}`);
    await comeBack();
    await expectSignedIn(router, 'screen-welcome', '/welcome');
    expect(router.state.location.search).toEqual({ next });
  });

  it('토큰을 받는 동안에만 버튼이 진행 중이다', async () => {
    const response = gate();
    onExchange(async () => {
      await response.opened;
      return tokens();
    });
    const { router, button } = await startLogin();
    await comeBack();
    await waitFor(() => expect(button).toHaveAttribute('aria-busy', 'true'));
    response.release();
    await expectSignedIn(router, 'screen-team-new', NEXT);
  });

  it('창 닫힘 신호가 돌아온 주소보다 먼저 와도 로그인이 끝난다', async () => {
    const { router } = await startLogin();
    await act(async () => void emitBrowserFinished());
    await comeBack();
    await expectSignedIn(router, 'screen-team-new', NEXT);
  });

  it('창 닫힘 신호만 오면 안내 없이 로그인 화면에 두고 verifier를 남긴다', async () => {
    const { router } = await startLogin();
    const before = pending();
    await act(async () => void emitBrowserFinished());
    await flush();
    expectLoginScreen(router);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(pending()).toEqual(before);
    expect(exchanges).toEqual([]);
  });

  it('로그인을 시작하지 않았으면 돌아온 주소를 무시한다', async () => {
    const { router, button } = await openLogin();
    await waitFor(() => expect(listening('appUrlOpen')).toBe(true));
    await comeBack();
    await flush();
    expectLoginScreen(router);
    expect(button).not.toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(exchanges).toEqual([]);
  });

  it.each([
    'site.odostudio.app://invite?code=other',
    'https://odostudio.site/login?code=other',
    'other.app://login?code=other',
    'site.odostudio.app://login',
  ])('로그인 결과가 아닌 주소(%s)는 무시하고 verifier를 남긴다', async (other) => {
    const { router } = await startLogin();
    const before = pending()!;
    await comeBack(other);
    await flush();
    expect(pending()).toEqual(before);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(exchanges).toEqual([]);

    await comeBack();
    await expectSignedIn(router, 'screen-team-new', NEXT);
    expect(exchanges.map((exchange) => exchange.code)).toEqual(['code-1']);
  });

  it('같은 주소가 동시에 두 번 와도 코드는 한 번만 보낸다', async () => {
    const response = gate();
    onExchange(async () => {
      await response.opened;
      return tokens();
    });
    const { router } = await startLogin();
    await act(async () => {
      emitAppUrl(RETURN_URL);
      emitAppUrl(RETURN_URL);
    });
    await waitFor(() => expect(exchanges.length).toBeGreaterThan(0));
    await flush();
    response.release();
    await expectSignedIn(router, 'screen-team-new', NEXT);
    expect(exchanges).toHaveLength(1);
  });
});

describe('앱 로그인: 실패', () => {
  it.each([
    {
      name: '서버가 거부하면(401)',
      respond: () => apiError('APP_LOGIN_FAILED', 401),
      returnUrl: RETURN_URL,
      message: REJECTED,
      keeps: false,
    },
    {
      name: '카카오 로그인에 실패해 돌아오면',
      respond: () => tokens(),
      returnUrl: 'site.odostudio.app://login?error=login_failed',
      message: REJECTED,
      keeps: false,
    },
    {
      name: '연결에 실패하면',
      respond: () => HttpResponse.error(),
      returnUrl: RETURN_URL,
      message: OFFLINE,
      keeps: true,
    },
    // 5xx의 문구는 계약이 정하지 않았다
    { name: '서버 오류(503)면', respond: () => apiError('SERVER_BUSY', 503), returnUrl: RETURN_URL, keeps: true },
  ])('$name 안내를 보여 주고, 다시 로그인하면 처음의 next로 간다', async ({ respond, returnUrl, message, keeps }) => {
    onExchange(respond);
    const { router } = await startLogin();
    const before = pending()!;
    await comeBack(returnUrl);

    const alert = await screen.findByRole('alert');
    if (message) expect(alert).toHaveTextContent(message);
    expectLoginScreen(router);
    await waitFor(() => expect(pending()).toEqual(keeps ? before : undefined));
    expect(native.store.has('refreshToken')).toBe(false);

    onExchange();
    fireEvent.click(await loginButton());
    await waitFor(() => expect(native.opened).toHaveLength(2));
    expect(pending()!.verifier).not.toBe(before.verifier);
    await comeBack();
    await expectSignedIn(router, 'screen-team-new', NEXT);
  });

  it('로그인 창을 열지 못하면 안내를 보여 준다', async () => {
    native.fail.open = true;
    const { router, button } = await openLogin();
    fireEvent.click(button);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expectLoginScreen(router);
  });

  it('verifier를 저장하지 못하면 창을 열지 않고 안내를 보여 준다', async () => {
    native.fail.set = ['pendingLogin'];
    const { router, button } = await openLogin();
    fireEvent.click(button);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expectLoginScreen(router);
    expect(native.opened).toEqual([]);
  });

  it('받은 갱신 토큰을 저장하지 못하면 로그인하지 않고 안내를 보여 준다', async () => {
    const { router } = await startLogin();
    native.fail.set = ['refreshToken'];
    await comeBack();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expectLoginScreen(router);
  });
});

describe('앱 로그인: 돌아갈 주소 검사', () => {
  it.each(['https://evil.com', '//evil.com', '/..//evil.com'])('주소의 next가 %s면 홈으로 간다', async (next) => {
    const { router } = await startLogin(`/login?next=${encodeURIComponent(next)}`);
    await comeBack();
    await expectSignedIn(router, 'screen-home', '/');
  });

  it.each(['//evil.com', 'https://evil.com'])('저장해 둔 next가 %s면 홈으로 간다', async (next) => {
    native.store.set('pendingLogin', { verifier: SAVED_VERIFIER, next });
    native.launchUrl = RETURN_URL;
    const { router } = openApp('/');
    await expectSignedIn(router, 'screen-home', '/');
  });
});

describe('앱 로그인: 로그인 창이 떠 있는 동안 앱이 종료됐다 켜짐(Android)', () => {
  beforeEach(() => {
    native.launchUrl = RETURN_URL;
  });

  const savePending = () => native.store.set('pendingLogin', { verifier: SAVED_VERIFIER, next: NEXT });

  it('켠 주소로 로그인을 마치고 next로 간다', async () => {
    savePending();
    const { router } = openApp('/');
    await expectSignedIn(router, 'screen-team-new', NEXT);
    expect(exchanges).toEqual([{ code: 'code-1', verifier: SAVED_VERIFIER }]);
    expect(pending()).toBeUndefined();
  });

  it('같은 주소가 appUrlOpen으로도 오면 한 번만 처리한다', async () => {
    const response = gate();
    onExchange(async () => {
      await response.opened;
      return tokens();
    });
    savePending();
    const { router } = openApp('/');
    await waitFor(() => expect(exchanges).toHaveLength(1));
    await comeBack();
    await flush();
    response.release();
    await expectSignedIn(router, 'screen-team-new', NEXT);
    expect(exchanges).toHaveLength(1);
  });

  it.each([
    { name: '서버가 거부하면(401)', respond: () => apiError('APP_LOGIN_FAILED', 401), message: REJECTED, keeps: false },
    { name: '연결에 실패하면', respond: () => HttpResponse.error(), message: OFFLINE, keeps: true },
  ])('$name 로그인 화면에 안내를 보여 주고, 다시 로그인하면 처음의 next로 간다', async (failure) => {
    onExchange(failure.respond);
    savePending();
    const { router } = openApp('/');
    expect(await screen.findByRole('alert')).toHaveTextContent(failure.message);
    expectLoginScreen(router);
    expect(pending()?.verifier).toBe(failure.keeps ? SAVED_VERIFIER : undefined);

    onExchange();
    fireEvent.click(await loginButton());
    await waitFor(() => expect(native.opened).toHaveLength(1));
    await comeBack();
    await expectSignedIn(router, 'screen-team-new', NEXT);
  });

  it('시작한 로그인이 없으면 옛 주소는 버리고 저장한 토큰으로 로그인을 유지한다', async () => {
    native.store.set('refreshToken', 'refresh-old');
    server.use(
      http.post(url('/api/auth/app/refresh'), () =>
        HttpResponse.json({ accessToken: testAccessToken(42), expiresIn: 1800, refreshToken: 'refresh-2' }),
      ),
    );
    const { router } = openApp('/');
    await expectSignedIn(router, 'screen-home', '/');
    expect(exchanges).toEqual([]);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

// Android는 종료한 앱을 되살릴 때, 돌아온 주소를 appUrlOpen으로 주고 처음 앱을 켠 주소도 다시 준다
describe('앱 로그인: 종료된 앱이 되살아남(Android)', () => {
  const OLD_URL = 'site.odostudio.app://login?code=old';
  const NEW_URL = 'site.odostudio.app://login?code=new';

  /** 옛 로그인 주소로 켜진 앱에서 새로 로그인하던 중 앱이 종료됐다 되살아난다. 저장소와 켠 주소는 남는다 */
  async function reviveDuringNewLogin() {
    native.launchUrl = OLD_URL;
    await startLogin();
    const started = pending();
    cleanup();
    resetSession();
    native.listeners.clear();
    const { router } = openApp(LOGIN_PATH);
    await waitFor(() => expect(listening('appUrlOpen')).toBe(true));
    return { router, started };
  }

  it('켠 주소 없이 appUrlOpen만 와도 로그인을 마친다', async () => {
    native.store.set('pendingLogin', { verifier: SAVED_VERIFIER, next: NEXT });
    const { router } = openApp('/');
    await waitFor(() => expect(listening('appUrlOpen')).toBe(true));
    await comeBack();
    await expectSignedIn(router, 'screen-team-new', NEXT);
    expect(exchanges).toEqual([{ code: 'code-1', verifier: SAVED_VERIFIER }]);
  });

  it('옛 주소만 다시 오면 안내 없이 로그인 화면에 두고 verifier를 남긴다', async () => {
    onExchange(() => apiError('APP_LOGIN_FAILED', 401));
    const { router, started } = await reviveDuringNewLogin();
    await comeBack(OLD_URL);
    await loginButton();
    await flush();
    expectLoginScreen(router);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(exchanges).toEqual([]);
    expect(pending()?.verifier).toBe(started!.verifier);
  });

  it('옛 주소와 새 주소가 차례로 오면 새 코드로 로그인한다', async () => {
    onExchange(() => (exchanges.at(-1)!.code === 'new' ? tokens() : apiError('APP_LOGIN_FAILED', 401)));
    const { router, started } = await reviveDuringNewLogin();
    await act(async () => {
      emitAppUrl(OLD_URL);
      emitAppUrl(NEW_URL);
    });
    await expectSignedIn(router, 'screen-team-new', NEXT);
    expect(exchanges).toEqual([{ code: 'new', verifier: started!.verifier }]);
  });
});

describe('앱 로그인: iOS', () => {
  beforeEach(() => {
    resetNative('ios');
    localStorage.setItem('odo.app.installed', '1');
  });

  async function pressLogin() {
    const app = await openLogin();
    fireEvent.click(app.button);
    await waitFor(() => expect(native.loginWindowCalls).toHaveLength(1));
    return app;
  }

  it('로그인 창에 주소와 돌아올 형식을 넘기고, 받은 주소로 로그인한다', async () => {
    native.loginWindowResult = { kind: 'url', url: RETURN_URL };
    const { router } = await pressLogin();
    await expectSignedIn(router, 'screen-team-new', NEXT);

    const [call] = native.loginWindowCalls;
    expect(call!.callbackScheme).toBe('site.odostudio.app');
    const opened = new URL(call!.url);
    expect(`${opened.origin}${opened.pathname}`).toBe(url('/oauth2/authorization/kakao'));
    expect(opened.searchParams.get('client')).toBe('app');
    expect(opened.searchParams.get('challenge')).toHaveLength(43);
    expect(exchanges.map((exchange) => exchange.code)).toEqual(['code-1']);
    expect(native.opened).toEqual([]);
  });

  it('창을 취소하면 안내 없이 로그인 화면에 두고 verifier를 남긴다', async () => {
    native.loginWindowResult = { kind: 'cancel' };
    const { router, button } = await pressLogin();
    await flush();
    expectLoginScreen(router);
    expect(button).not.toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(pending()).toBeDefined();
    expect(exchanges).toEqual([]);
    expect(native.opened).toEqual([]);
  });

  it('로그인 창이 오류로 끝나면 안내를 보여 준다', async () => {
    native.loginWindowResult = { kind: 'error' };
    const { router } = await pressLogin();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expectLoginScreen(router);
  });
});
