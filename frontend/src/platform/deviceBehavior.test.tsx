import { createBrowserHistory, RouterProvider, type RouterHistory } from '@tanstack/react-router';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { barStyle, emitBackButton, listening, native, resetNative, type Platform } from '../test/nativePlugins';
import { createQueryClient } from '../api/queryClient';
import { createAppRouter } from '../app/router';
import { expireSession } from '../auth/session';
import { FakeMedia } from '../test/fakeMedia';
import { refreshOk } from '../test/openApp';
import { server } from '../test/server';
import { testAccessToken } from '../test/tokens';
import { showToast } from '../ui/toast';

// 15_MobileApp_spec.md "화면별 구성"의 안드로이드 뒤로 가기와 상태 표시줄

vi.mock('@aparajita/capacitor-secure-storage', async () =>
  (await import('../test/nativePlugins')).secureStorageModule(),
);
vi.mock('@capacitor/browser', async () => (await import('../test/nativePlugins')).browserModule());
vi.mock('@capacitor/app', async () => (await import('../test/nativePlugins')).appModule());
vi.mock('@capacitor/core', async (importOriginal) =>
  (await import('../test/nativePlugins')).coreModule(await importOriginal()),
);

const APP_SERVER = 'https://odostudio.site';
const DISCARD = '쓰던 내용을 버릴까요?';
const SAFE_AREA_TOP = '--safe-area-inset-top';

/** 앱은 운영 서버를, 웹은 같은 주소를 부른다 */
function fakeApi(base: string) {
  const get = (path: string, body: Parameters<typeof HttpResponse.json>[0]) =>
    http.get(`${base}${path}`, () => HttpResponse.json(body));
  const noContent = () => new HttpResponse(null, { status: 204 });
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
    // 연습실 상세(더 보기 메뉴가 있는 화면)
    get('/api/teams/7', { id: 7, name: '블랙홀', description: null, leaderName: '박준하', myRole: 'LEADER' }),
    get('/api/practice-rooms/3', {
      id: 3,
      teamId: 7,
      name: '합정 A룸',
      address: null,
      password: null,
      rentalFee: null,
      memo: null,
    }),
    // 영상 상세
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
    http.put(`${base}/api/practice-videos/31/views/me`, noContent),
  );
}

function signInApp(platform: Platform = 'android') {
  resetNative(platform);
  // 아이폰은 설치한 뒤 처음 여는 것이 아니어야 저장한 토큰을 쓴다
  localStorage.setItem('odo.app.installed', '1');
  native.store.set('refreshToken', 'refresh-1');
}

beforeEach(() => {
  vi.stubGlobal('__NATIVE_APP__', true);
  signInApp();
  fakeApi(APP_SERVER);
  server.use(
    http.post(`${APP_SERVER}/api/auth/app/refresh`, () =>
      HttpResponse.json({ accessToken: testAccessToken(42), expiresIn: 1800, refreshToken: 'refresh-2' }),
    ),
  );
});

let history: RouterHistory | undefined;

afterEach(() => {
  cleanup();
  history?.destroy();
  FakeMedia.restore();
  document.documentElement.style.removeProperty(SAFE_AREA_TOP);
});

// openApp의 메모리 기록은 뒤로 가기에 "쓰던 내용을 버릴까요?"를 묻지 않아, 앱처럼 브라우저 기록으로 연다
function openApp(path: string) {
  window.history.replaceState(null, '', path);
  history = createBrowserHistory();
  const router = createAppRouter(history, { requireLogin: true, queryClient: createQueryClient() });
  render(<RouterProvider router={router} />);
  return { router };
}

type App = ReturnType<typeof openApp>;

// 브라우저 기록의 뒤로 가기는 나중에 반영된다
const flush = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));
const path = (app: App) => app.router.state.location.pathname;

/** 화면을 차례로 열어 앞 화면을 쌓는다. 마지막 화면이 그려질 때까지 기다린다 */
async function visit(testId: string, first: string, ...rest: string[]) {
  const app = openApp(first);
  await screen.findByTestId(/^screen-/);
  for (const href of rest) await act(() => app.router.navigate({ href }));
  await screen.findByTestId(`screen-${testId}`);
  return app;
}

async function pressBack(app: App) {
  await waitFor(() => expect(listening('backButton')).toBe(true));
  await act(async () => void emitBackButton(app.router.history.canGoBack()));
  await flush();
}

async function expectScreen(app: App, testId: string, pathname: string) {
  expect(await screen.findByTestId(`screen-${testId}`)).toBeInTheDocument();
  await waitFor(() => expect(path(app)).toBe(pathname));
}

const teamName = () => screen.getByRole('textbox', { name: '팀 이름' });

/** 팀 만들기에 이름을 쓰다가 뒤로 가기를 눌러 확인 창이 뜬 상태 */
async function backWhileWriting() {
  const app = await visit('team-new', '/teams', '/teams/new');
  fireEvent.change(teamName(), { target: { value: '블랙홀' } });
  await pressBack(app);
  expect(await screen.findByRole('alertdialog', { name: DISCARD })).toBeInTheDocument();
  return app;
}

describe('안드로이드 뒤로 가기', () => {
  it('앞 화면이 있으면 돌아가고 앱은 닫지 않는다', async () => {
    const app = await visit('team-new', '/teams', '/teams/new');
    await pressBack(app);
    await expectScreen(app, 'no-team', '/teams');
    expect(native.closedBy).toEqual([]);
  });

  // exitApp은 화면을 없애 올리던 영상이 끊긴다
  it('돌아갈 화면이 없으면 화면을 그대로 둔 채 앱을 뒤로 보낸다', async () => {
    const app = await visit('no-team', '/teams');
    await pressBack(app);
    expect(native.closedBy).toEqual(['minimizeApp']);
    await expectScreen(app, 'no-team', '/teams');
  });

  it('로그인 화면에서도 앱을 닫는다', async () => {
    native.store.clear();
    const app = await visit('login', '/login');
    await pressBack(app);
    expect(native.closedBy).toEqual(['minimizeApp']);
  });

  it('영상이 전체 화면이면 전체 화면만 끝내고, 한 번 더 누르면 앞 화면으로 간다', async () => {
    const fullscreen = FakeMedia.fullscreen();
    const app = await visit('video-detail', '/teams', '/teams/7/videos/31');
    fireEvent.click(await screen.findByRole('button', { name: '전체 화면' }));
    expect(fullscreen.element()).toBe(screen.getByTestId('video-player'));

    await pressBack(app);
    expect(fullscreen.element()).toBeNull();
    await expectScreen(app, 'video-detail', '/teams/7/videos/31');

    await pressBack(app);
    await expectScreen(app, 'no-team', '/teams');
    expect(native.closedBy).toEqual([]);
  });

  it('쓰던 내용이 있으면 버릴지 묻고, "버리기"를 누르면 앞 화면으로 간다', async () => {
    const app = await backWhileWriting();
    expect(path(app)).toBe('/teams/new');
    expect(screen.getByDisplayValue('블랙홀')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '버리기' }));
    await expectScreen(app, 'no-team', '/teams');
    expect(native.closedBy).toEqual([]);
  });

  it('확인 창이 떠 있을 때 다시 누르면 창만 닫히고 입력이 남는다', async () => {
    const app = await backWhileWriting();
    await pressBack(app);
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(path(app)).toBe('/teams/new');
    expect(teamName()).toHaveValue('블랙홀');
    expect(native.closedBy).toEqual([]);
  });

  it('시트가 열려 있으면 시트만 닫고, 다시 누르면 앞 화면으로 간다', async () => {
    const app = await visit('no-team', '/teams/new', '/teams');
    fireEvent.click(await screen.findByRole('button', { name: /^이름/ }));
    await screen.findByRole('dialog', { name: '이름 바꾸기' });

    await pressBack(app);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(path(app)).toBe('/teams');
    expect(native.closedBy).toEqual([]);

    await pressBack(app);
    await expectScreen(app, 'team-new', '/teams/new');
  });

  it('더 보기 메뉴가 열려 있으면 메뉴만 닫는다', async () => {
    const app = await visit('practice-room-detail', '/teams', '/teams/7/practice-rooms/3');
    fireEvent.click(await screen.findByRole('button', { name: '더 보기' }));
    await screen.findByRole('dialog', { name: '더 보기' });

    await pressBack(app);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(path(app)).toBe('/teams/7/practice-rooms/3');
    expect(native.closedBy).toEqual([]);
  });

  it('팀 목록 카드가 열려 있으면 카드만 닫는다', async () => {
    server.use(
      http.get(`${APP_SERVER}/api/teams`, () => HttpResponse.json([{ id: 7, name: '블랙홀', myRole: 'LEADER' }])),
      http.get(`${APP_SERVER}/api/teams/7/schedules`, () => HttpResponse.json({ items: [], totalCount: 0 })),
    );
    const app = await visit('schedules', '/notifications', '/teams/7/schedules');
    fireEvent.click(within(await screen.findByTestId('team-bar')).getByRole('button'));
    await screen.findByTestId('team-switch-popover');

    await pressBack(app);
    await waitFor(() => expect(screen.queryByTestId('team-switch-popover')).not.toBeInTheDocument());
    expect(path(app)).toBe('/teams/7/schedules');
    expect(native.closedBy).toEqual([]);
  });

  /** 일정 만들기에서 시트를 연다. 시트에는 앞 단계와 다음 단계가 있다 */
  async function openStepSheet(field: RegExp, title: string) {
    server.use(
      http.get(`${APP_SERVER}/api/teams/7/practice-rooms`, () =>
        HttpResponse.json([{ id: 3, name: '합정 A룸', address: null }]),
      ),
      http.get(`${APP_SERVER}/api/teams/7/members`, () =>
        HttpResponse.json([
          { accountId: 42, name: '박준하', generation: 24, role: 'LEADER' },
          { accountId: 50, name: '김서연', generation: 23, role: 'MEMBER' },
        ]),
      ),
      http.get(`${APP_SERVER}/api/teams/7/performances`, () => HttpResponse.json([])),
    );
    const app = await visit('schedule-new', '/teams', '/teams/7/schedules/new');
    fireEvent.click(await screen.findByRole('button', { name: field }));
    return { app, sheet: await screen.findByRole('dialog', { name: title }) };
  }

  it('시트의 다음 단계에서는 앞 단계로 가고, 다시 누르면 시트를 닫는다', async () => {
    const { app, sheet } = await openStepSheet(/^장소/, '장소 고르기');
    fireEvent.click(await within(sheet).findByRole('button', { name: '새 연습실 등록' }));
    fireEvent.change(await within(sheet).findByRole('textbox', { name: '이름' }), { target: { value: '홍대 C룸' } });

    await pressBack(app);
    expect(await screen.findByRole('dialog', { name: '장소 고르기' })).toBeInTheDocument();
    expect(await screen.findByText('합정 A룸')).toBeInTheDocument();

    await pressBack(app);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(path(app)).toBe('/teams/7/schedules/new');
    expect(native.closedBy).toEqual([]);
  });

  it('공연 명단 불러오기에서 누르면 고르던 필수 참여자가 남아 있는 앞 단계로 간다', async () => {
    const { app, sheet } = await openStepSheet(/^필수 참여자/, '필수 참여자');
    fireEvent.click(await within(sheet).findByRole('checkbox', { name: /김서연/ }));
    fireEvent.click(within(sheet).getByRole('button', { name: '공연 명단 불러오기' }));
    await screen.findByRole('dialog', { name: '공연 명단 불러오기' });

    await pressBack(app);
    const back = await screen.findByRole('dialog', { name: '필수 참여자' });
    expect(await within(back).findByRole('checkbox', { name: /김서연/ })).toBeChecked();
    expect(native.closedBy).toEqual([]);
  });

  // 토스트도 role이 dialog라, 열린 창으로 세면 떠 있는 3~5초 동안 뒤로 가기가 듣지 않는다
  it('토스트가 떠 있어도 앞 화면으로 간다', async () => {
    const app = await visit('team-new', '/teams', '/teams/new');
    act(() => showToast('복사했어요'));
    await screen.findByTestId('toast');

    await pressBack(app);
    await expectScreen(app, 'no-team', '/teams');
    expect(native.closedBy).toEqual([]);
  });

  // 기록에는 로그인이 끝나기 전에 본 화면이 남아 있다. 그리로 가면 로그인 화면으로 되돌아와 앱을 나갈 수 없다
  it.each([
    ['로그아웃한 뒤', async () => void fireEvent.click(await screen.findByRole('button', { name: '로그아웃' }))],
    ['로그인이 만료된 뒤', async () => expireSession()],
  ])('여러 화면을 열고 %s에는, 로그인 화면에서 한 번 누르면 앱을 뒤로 보낸다', async (_, endSession) => {
    server.use(http.post(`${APP_SERVER}/api/auth/app/logout`, () => new HttpResponse(null, { status: 204 })));
    const app = await visit('no-team', '/notifications', '/teams/new', '/teams');
    await act(endSession);
    await expectScreen(app, 'login', '/login');

    await pressBack(app);
    expect(native.closedBy).toEqual(['minimizeApp']);
    await expectScreen(app, 'login', '/login');
  });

  it('웹에서는 뒤로 가기를 가로채지 않는다', async () => {
    vi.stubGlobal('__NATIVE_APP__', false);
    fakeApi('');
    server.use(refreshOk);
    await visit('no-team', '/teams');
    await flush();
    expect(listening('backButton')).toBe(false);
  });
});

describe('상태 표시줄 글자색', () => {
  const setSafeAreaTop = (value: string) => document.documentElement.style.setProperty(SAFE_AREA_TOP, value);
  const expectBar = (style: 'LIGHT' | 'DARK') => waitFor(() => expect(barStyle('StatusBar')).toBe(style));

  async function openVideo() {
    const app = await visit('video-detail', '/teams', '/teams/7/videos/31');
    await screen.findByRole('slider', { name: '재생 위치' });
    return app;
  }

  // 'DEFAULT'는 휴대폰이 다크 모드일 때 흰 바탕에 흰 글자가 된다
  it.each([
    ['회색 화면', 'no-team', '/teams'],
    ['흰 화면', 'team-new', '/teams/new'],
    ['로그인 화면', 'login', '/login'],
  ])('%s에서는 어두운 글자다', async (_, testId, href) => {
    if (testId === 'login') native.store.clear();
    await visit(testId, href);
    await expectBar('LIGHT');
  });

  it.each<[string, Platform]>([
    ['Android', 'android'],
    ['iOS', 'ios'],
  ])('%s: 영상 상세에서만 밝은 글자이고, 나오면 어두운 글자로 돌아온다', async (_, platform) => {
    signInApp(platform);
    // Android는 Capacitor가 상태 표시줄 높이를 넣어 준다
    if (platform === 'android') setSafeAreaTop('24px');
    const app = await openVideo();
    await expectBar('DARK');
    expect(barStyle('NavigationBar')).toBe('LIGHT');

    act(() => app.router.history.back());
    await screen.findByTestId('screen-no-team');
    await expectBar('LIGHT');
  });

  // iOS는 bar를 구분하지 않고 마지막에 정한 값을 상태 표시줄에 쓴다
  it('상태 표시줄을 내비게이션 막대보다 나중에 정한다', async () => {
    signInApp('ios');
    await openVideo();
    await expectBar('DARK');
    await flush();
    expect(native.barStyles.at(-1)).toEqual({ bar: 'StatusBar', style: 'DARK' });
  });

  it('Android의 오래된 WebView에서는 상태 표시줄 자리가 흰 띠라 영상 상세에서도 어두운 글자다', async () => {
    setSafeAreaTop('0px');
    await openVideo();
    await expectBar('LIGHT');
  });
});
