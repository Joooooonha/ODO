import { createBrowserHistory, RouterProvider, type RouterHistory } from '@tanstack/react-router';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { delay, http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  barStyle,
  emitBackButton,
  emitResume,
  listening,
  native,
  resetNative,
  type Platform,
} from '../test/nativePlugins';
import { createQueryClient } from '../api/queryClient';
import { createAppRouter } from '../app/router';
import { resetUploads, startUpload, useUploads } from '../performance/uploadStore';
import { FakeXhr } from '../test/fakeXhr';
import { server } from '../test/server';
import { testAccessToken } from '../test/tokens';

// 15_MobileApp_spec.md "오래된 앱 버전", "화면별 구성"의 업데이트 안내

vi.mock('@aparajita/capacitor-secure-storage', async () =>
  (await import('../test/nativePlugins')).secureStorageModule(),
);
vi.mock('@capacitor/browser', async () => (await import('../test/nativePlugins')).browserModule());
vi.mock('@capacitor/app', async () => (await import('../test/nativePlugins')).appModule());
vi.mock('@capacitor/core', async (importOriginal) =>
  (await import('../test/nativePlugins')).coreModule(await importOriginal()),
);

const APP_SERVER = 'https://odostudio.site';
const STORE = 'https://play.google.com/store/apps/details?id=site.odostudio.app';
const TITLE = '새 버전으로 업데이트해 주세요';
const NOW = new Date('2027-01-20T10:00:00Z').getTime();
const MINUTE = 60_000;

const ALLOWED = () => HttpResponse.json({ updateRequired: false, storeUrl: STORE });
const REQUIRED = () => HttpResponse.json({ updateRequired: true, storeUrl: STORE });

type Answer = () => Response | Promise<Response>;

/** 버전 확인 서버. 받은 요청을 모으고, answer를 바꾸면 다음 확인부터 그렇게 답한다 */
function versionServer(answer: Answer) {
  const api = {
    answer,
    requests: [] as { path: string; query: Record<string, string>; authorization: string | null }[],
  };
  server.use(
    http.get('*/api/app/version-check', ({ request }) => {
      const url = new URL(request.url);
      api.requests.push({
        path: url.origin + url.pathname,
        query: Object.fromEntries(url.searchParams),
        authorization: request.headers.get('Authorization'),
      });
      return api.answer();
    }),
  );
  return api;
}

function fakeApi(base: string) {
  const get = (path: string, body: Parameters<typeof HttpResponse.json>[0]) =>
    http.get(`${base}${path}`, () => HttpResponse.json(body));
  server.use(
    get('/api/teams', []),
    get('/api/me', { id: 42, name: '박준하' }),
    get('/api/join-requests/me', []),
    get('/api/notifications', { items: [], nextCursor: null }),
    get('/api/notifications/unseen', { hasNew: false }),
    http.get(
      `${base}/api/notifications/stream`,
      () => new HttpResponse('retry: 600000\n\n', { headers: { 'Content-Type': 'text/event-stream' } }),
    ),
    get('/api/practice-videos/31', {
      id: 31,
      performanceId: 3,
      songId: 13,
      songName: 'Supernova',
      title: 'Supernova 후렴 정면',
      description: null,
      uploaderAccountId: 50,
      uploaderName: '김서연',
      status: 'READY',
      uploadedAt: '2026-11-26T10:00:00Z',
      playCount: 0,
      mine: false,
      viewedByMe: true,
      playback: { url: 'https://media.test/31.mp4', expiresAt: '2099-01-01T00:00:00Z' },
    }),
    get('/api/practice-videos/31/threads', []),
    get('/api/performances/3/members', []),
    http.put(`${base}/api/practice-videos/31/views/me`, () => new HttpResponse(null, { status: 204 })),
    http.post(`${base}/api/performances/3/practice-videos`, () =>
      HttpResponse.json(
        {
          video: { id: 50 },
          upload: { method: 'PUT', url: 'https://r2.example/upload/50', headers: { 'Content-Type': 'video/mp4' } },
        },
        { status: 201 },
      ),
    ),
    http.get(`${base}/api/performances/3/practice-videos`, () => HttpResponse.json({ items: [], nextCursor: null })),
  );
}

function signIn(platform: Platform = 'android') {
  resetNative(platform);
  localStorage.setItem('odo.app.installed', '1');
  native.store.set('refreshToken', 'refresh-1');
}

let history: RouterHistory | undefined;

beforeEach(() => {
  // 시각만 바꾼다. 기다리는 타이머는 실제로 흐른다
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  vi.stubGlobal('__NATIVE_APP__', true);
  signIn();
  fakeApi(APP_SERVER);
  server.use(
    http.post(`${APP_SERVER}/api/auth/app/refresh`, () =>
      HttpResponse.json({ accessToken: testAccessToken(42), expiresIn: 1800, refreshToken: 'refresh-2' }),
    ),
  );
});

afterEach(() => {
  cleanup();
  history?.destroy();
  resetUploads();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function openApp(path: string) {
  window.history.replaceState(null, '', path);
  history = createBrowserHistory();
  const router = createAppRouter(history, { requireLogin: true, queryClient: createQueryClient() });
  render(<RouterProvider router={router} />);
  return router;
}

const flush = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));
const guidance = () => screen.queryByRole('heading', { name: TITLE });
const pass = (ms: number) => void vi.setSystemTime(Date.now() + ms);

/** 앱을 떠났다가 돌아온다 */
async function comeBack() {
  await waitFor(() => expect(listening('resume')).toBe(true));
  await act(async () => void emitResume());
  await flush();
}

const checked = (api: ReturnType<typeof versionServer>, times: number) =>
  waitFor(() => expect(api.requests).toHaveLength(times));

describe('확인 요청', () => {
  it.each([
    ['android', 'ANDROID'],
    ['ios', 'IOS'],
  ] as const)(
    '%s: 켤 때 플랫폼과 빌드 번호를 한 번 보내고, 로그인했어도 토큰을 싣지 않는다',
    async (platform, sent) => {
      signIn(platform);
      native.build = '12';
      const api = versionServer(ALLOWED);
      openApp('/teams');
      expect(await screen.findByTestId('screen-no-team')).toBeInTheDocument();
      await checked(api, 1);
      await flush();
      expect(api.requests).toEqual([
        { path: `${APP_SERVER}/api/app/version-check`, query: { platform: sent, build: '12' }, authorization: null },
      ]);
      expect(guidance()).not.toBeInTheDocument();
    },
  );

  it('웹은 확인하지 않는다', async () => {
    vi.stubGlobal('__NATIVE_APP__', false);
    fakeApi(window.location.origin);
    server.use(
      http.post('/api/auth/refresh', () => HttpResponse.json({ accessToken: testAccessToken(42), expiresIn: 1800 })),
    );
    const api = versionServer(REQUIRED);
    openApp('/teams');
    expect(await screen.findByTestId('screen-no-team')).toBeInTheDocument();
    await flush();
    expect(api.requests).toEqual([]);
    expect(guidance()).not.toBeInTheDocument();
  });
});

describe('업데이트가 필요하면', () => {
  async function expectOnlyGuidance() {
    expect(await screen.findByRole('heading', { name: TITLE })).toBeInTheDocument();
    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual(['업데이트']);
    expect(screen.queryByTestId(/^screen-/)).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  }

  it('보던 화면 대신 안내만 보인다', async () => {
    versionServer(REQUIRED);
    openApp('/teams');
    await expectOnlyGuidance();
  });

  it('로그인하지 않았어도 안내만 보인다', async () => {
    native.store.delete('refreshToken');
    versionServer(REQUIRED);
    openApp('/login');
    await expectOnlyGuidance();
  });

  it('로그인 확인이 끝나지 않았어도 안내가 보인다', async () => {
    server.use(http.post(`${APP_SERVER}/api/auth/app/refresh`, () => delay('infinite')));
    versionServer(REQUIRED);
    openApp('/teams');
    await expectOnlyGuidance();
  });

  it('시트가 열려 있었어도 안내만 보인다', async () => {
    const api = versionServer(ALLOWED);
    openApp('/teams');
    fireEvent.click(await screen.findByRole('button', { name: /^이름/ }));
    await screen.findByRole('dialog', { name: '이름 바꾸기' });
    api.answer = REQUIRED;
    pass(61 * MINUTE);
    await comeBack();
    await expectOnlyGuidance();
  });

  it('"업데이트"를 누르면 앱 밖에서 스토어를 열고, 안내는 그대로다', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    versionServer(REQUIRED);
    openApp('/teams');
    fireEvent.click(await screen.findByRole('button', { name: '업데이트' }));
    expect(open.mock.calls).toEqual([[STORE, '_blank', 'noopener']]);
    expect(guidance()).toBeInTheDocument();
  });

  it('뒤로 가기는 앞 화면이 있어도 앱을 나간다', async () => {
    const api = versionServer(ALLOWED);
    const router = openApp('/teams');
    await screen.findByTestId('screen-no-team');
    await act(() => router.navigate({ href: '/teams/new' }));
    await screen.findByTestId('screen-team-new');
    api.answer = REQUIRED;
    pass(61 * MINUTE);
    await comeBack();
    await screen.findByRole('heading', { name: TITLE });

    await act(async () => void emitBackButton(router.history.canGoBack()));
    await flush();
    expect(native.closedBy).toEqual(['minimizeApp']);
    expect(router.state.location.pathname).toBe('/teams/new');
    expect(guidance()).toBeInTheDocument();
  });

  // 영상 화면의 상태 표시줄은 밝은 글자라, 흰 바탕의 안내에서는 보이지 않는다
  it('영상 화면에서 떠도 상태 표시줄의 글자가 보이고, 풀리면 돌아온다', async () => {
    const api = versionServer(ALLOWED);
    openApp('/teams/7/videos/31');
    await screen.findByTestId('screen-video-detail');
    await waitFor(() => expect(barStyle('StatusBar')).toBe('DARK'));
    api.answer = REQUIRED;
    pass(61 * MINUTE);
    await comeBack();
    await screen.findByRole('heading', { name: TITLE });
    await waitFor(() => expect(barStyle('StatusBar')).toBe('LIGHT'));

    api.answer = ALLOWED;
    await comeBack();
    await screen.findByTestId('screen-video-detail');
    await waitFor(() => expect(barStyle('StatusBar')).toBe('DARK'));
  });

  it('올리던 영상은 끊기지 않는다', async () => {
    FakeXhr.install();
    const api = versionServer(ALLOWED);
    openApp('/teams');
    await screen.findByTestId('screen-no-team');
    await act(async () => {
      await startUpload(createQueryClient(), {
        teamId: 7,
        performanceId: 3,
        songId: 13,
        songName: 'Supernova',
        title: 'Supernova 후렴',
        description: '',
        file: new File(['x'], 'a.mp4', { type: 'video/mp4' }),
      });
    });
    api.answer = REQUIRED;
    pass(61 * MINUTE);
    await comeBack();
    await screen.findByRole('heading', { name: TITLE });
    expect(FakeXhr.last.aborted).toBe(false);
    expect(useUploads.getState().uploads).toMatchObject([{ videoId: 50, phase: 'sending' }]);
  });
});

describe('확인하지 못하면', () => {
  it.each<[string, Answer]>([
    ['연결 실패', () => HttpResponse.error()],
    [
      '400',
      () => HttpResponse.json({ code: 'INVALID_REQUEST', message: '요청이 올바르지 않습니다.' }, { status: 400 }),
    ],
    ['401', () => HttpResponse.json({ code: 'UNAUTHORIZED', message: '로그인이 필요합니다.' }, { status: 401 })],
    [
      '503이면서 본문은 업데이트 필요',
      () => HttpResponse.json({ updateRequired: true, storeUrl: STORE }, { status: 503 }),
    ],
    ['JSON이 아닌 응답', () => HttpResponse.html('<html></html>')],
    ['필드가 없는 응답', () => HttpResponse.json({})],
    ['참이 아니라 글자인 updateRequired', () => HttpResponse.json({ updateRequired: 'true', storeUrl: STORE })],
    ['스토어 주소가 없는 응답', () => HttpResponse.json({ updateRequired: true, storeUrl: null })],
    ['https가 아닌 스토어 주소', () => HttpResponse.json({ updateRequired: true, storeUrl: 'javascript:alert(1)' })],
  ])('앱을 그대로 쓴다: %s', async (_name, answer) => {
    const api = versionServer(answer);
    openApp('/teams');
    expect(await screen.findByTestId('screen-no-team')).toBeInTheDocument();
    await checked(api, 1);
    await flush();
    expect(guidance()).not.toBeInTheDocument();
    expect(screen.getByTestId('screen-no-team')).toBeInTheDocument();
  });

  it('빌드 번호를 읽지 못하면 묻지 않고 앱을 그대로 쓰고, 돌아올 때 다시 해 본다', async () => {
    native.fail.info = true;
    const api = versionServer(REQUIRED);
    openApp('/teams');
    expect(await screen.findByTestId('screen-no-team')).toBeInTheDocument();
    await flush();
    expect(api.requests).toEqual([]);

    native.fail.info = false;
    await comeBack();
    expect(await screen.findByRole('heading', { name: TITLE })).toBeInTheDocument();
  });

  it('답을 기다리는 동안에도 화면이 보이고, 5초 안에 답이 없으면 다음에 돌아올 때 다시 확인한다', async () => {
    const api = versionServer(() => delay('infinite') as Promise<never>);
    openApp('/teams');
    expect(await screen.findByTestId('screen-no-team')).toBeInTheDocument();
    await checked(api, 1);
    // 아직 기다리는 중이면 겹쳐 보내지 않는다
    await comeBack();
    expect(api.requests).toHaveLength(1);

    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 5_500)));
    expect(screen.getByTestId('screen-no-team')).toBeInTheDocument();
    api.answer = REQUIRED;
    await comeBack();
    expect(await screen.findByRole('heading', { name: TITLE })).toBeInTheDocument();
    expect(api.requests).toHaveLength(2);
  }, 15_000);
});

describe('앱으로 돌아올 때', () => {
  it('마지막으로 확인한 지 1시간이 지나야 다시 확인한다', async () => {
    const api = versionServer(ALLOWED);
    openApp('/teams');
    await checked(api, 1);
    await flush();
    pass(59 * MINUTE);
    await comeBack();
    expect(api.requests).toHaveLength(1);

    pass(2 * MINUTE);
    await comeBack();
    await checked(api, 2);
    // 다시 확인한 때부터 1시간을 센다
    pass(59 * MINUTE);
    await comeBack();
    expect(api.requests).toHaveLength(2);
  });

  it('지난번에 확인하지 못했으면 1시간이 지나지 않아도 다시 확인한다', async () => {
    const api = versionServer(() => HttpResponse.error());
    openApp('/teams');
    await checked(api, 1);
    await flush();
    api.answer = REQUIRED;
    await comeBack();
    expect(await screen.findByRole('heading', { name: TITLE })).toBeInTheDocument();
    expect(api.requests).toHaveLength(2);
  });

  it('안내가 떠 있으면 돌아올 때마다 확인하고, 필요 없어지면 보던 화면으로 돌아간다', async () => {
    const api = versionServer(ALLOWED);
    const router = openApp('/teams/new');
    await screen.findByTestId('screen-team-new');
    api.answer = REQUIRED;
    pass(61 * MINUTE);
    await comeBack();
    await screen.findByRole('heading', { name: TITLE });
    await comeBack();
    expect(api.requests).toHaveLength(3);
    expect(guidance()).toBeInTheDocument();

    api.answer = ALLOWED;
    await comeBack();
    expect(await screen.findByTestId('screen-team-new')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/teams/new');
    expect(guidance()).not.toBeInTheDocument();
  });

  // 연결을 끊었다고 막힌 앱이 풀리면 안 된다
  it('안내가 떠 있을 때 확인하지 못하면 안내를 그대로 둔다', async () => {
    const api = versionServer(REQUIRED);
    openApp('/teams');
    await screen.findByRole('heading', { name: TITLE });
    api.answer = () => HttpResponse.error();
    await comeBack();
    await checked(api, 2);
    await flush();
    expect(guidance()).toBeInTheDocument();
  });
});
