import { fireEvent, screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../api/http';
import { getAccessToken, logout, startSession } from '../auth/session';
import type { NotificationItem } from '../notification/notificationApi';
import { runNotificationStream } from '../notification/notificationStream';
import { apiError } from '../test/apiError';
import { native, resetNative } from '../test/nativePlugins';
import { eventText, notification } from '../test/notificationApi';
import { openApp } from '../test/openApp';
import { server } from '../test/server';
import { testAccessToken } from '../test/tokens';

// 15_MobileApp_spec.md "웹과 앱의 코드 나누기": 앱의 화면 출처는 서버가 아니므로 모든 요청은 운영 서버로 간다.
// 처리기를 운영 서버의 전체 주소로만 둬, 다른 주소로 보낸 요청은 응답을 받지 못한다.
// 웹이 지금 출처를 쓰는 것은 기존 테스트가 확인한다(TeamTabScreen.test.tsx의 초대 링크, NotificationLive.test.tsx의 실시간 연결)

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

/** 보낸 요청을 "메서드 주소"로 모은다. 처리기가 없는 주소로 보낸 것도 들어온다 */
let requests: string[] = [];

beforeEach(() => {
  vi.stubGlobal('__NATIVE_APP__', true);
  resetNative();
  native.store.set('refreshToken', 'refresh-1');
  requests = [];
  server.events.on('request:start', ({ request }) => {
    // 버전 확인은 앱을 켤 때마다 보낸다. appVersion.test.tsx가 확인한다
    if (new URL(request.url).pathname === '/api/app/version-check') return;
    requests.push(`${request.method} ${request.url}`);
  });
});

afterEach(() => {
  server.events.removeAllListeners();
  Reflect.deleteProperty(navigator, 'clipboard');
});

const refreshOk = http.post(url('/api/auth/app/refresh'), () =>
  HttpResponse.json({ accessToken: testAccessToken(42), expiresIn: 1800, refreshToken: 'refresh-2' }),
);

/** 로그인하고, 그때까지의 요청 기록은 비운다 */
async function signIn() {
  server.use(refreshOk);
  await startSession();
  expect(requests).toEqual([`POST ${url('/api/auth/app/refresh')}`]);
  requests = [];
}

describe('앱: API 호출', () => {
  it('GET은 운영 서버로 접근 토큰을 붙여 보낸다', async () => {
    await signIn();
    let authorization: string | null = null;
    server.use(
      http.get(url('/api/me'), ({ request }) => {
        authorization = request.headers.get('Authorization');
        return HttpResponse.json({ id: 42, name: '박준하' });
      }),
    );
    expect(await api('/api/me')).toEqual({ id: 42, name: '박준하' });
    expect(authorization).toBe(`Bearer ${getAccessToken()}`);
    expect(requests).toEqual([`GET ${url('/api/me')}`]);
  });

  it('PATCH는 운영 서버로 JSON 본문을 보낸다', async () => {
    await signIn();
    let body: unknown = null;
    server.use(
      http.patch(url('/api/me'), async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ id: 42, name: '김서연' });
      }),
    );
    await api('/api/me', { method: 'PATCH', body: { name: '김서연' } });
    expect(body).toEqual({ name: '김서연' });
    expect(requests).toEqual([`PATCH ${url('/api/me')}`]);
  });

  it('401이면 운영 서버에서 갱신하고 같은 곳으로 다시 보낸다', async () => {
    await signIn();
    let calls = 0;
    server.use(
      http.get(url('/api/me'), () => {
        calls += 1;
        return calls === 1 ? apiError('UNAUTHENTICATED', 401) : HttpResponse.json({ id: 42 });
      }),
    );
    expect(await api('/api/me')).toEqual({ id: 42 });
    expect(requests).toEqual([
      `GET ${url('/api/me')}`,
      `POST ${url('/api/auth/app/refresh')}`,
      `GET ${url('/api/me')}`,
    ]);
  });

  it('로그아웃은 운영 서버를 부른다', async () => {
    await signIn();
    server.use(http.post(url('/api/auth/app/logout'), () => new HttpResponse(null, { status: 204 })));
    await logout();
    expect(requests).toEqual([`POST ${url('/api/auth/app/logout')}`]);
  });
});

describe('앱: 알림 실시간 연결', () => {
  it('운영 서버에 접근 토큰과 Last-Event-ID를 보내 연결하고, 알림을 받는다', async () => {
    await signIn();
    const item = notification(44);
    let headers: { authorization: string | null; lastEventId: string | null } | null = null;
    server.use(
      http.get(url('/api/notifications/stream'), ({ request }) => {
        headers = {
          authorization: request.headers.get('Authorization'),
          lastEventId: request.headers.get('Last-Event-ID'),
        };
        // 알림 하나를 보내고 닫는다. 다시 연결은 테스트가 끝난 뒤가 되도록 길게 둔다
        return new HttpResponse(`retry: 600000\n\n${eventText(item)}`, {
          headers: { 'Content-Type': 'text/event-stream' },
        });
      }),
    );

    const received: NotificationItem[] = [];
    const controller = new AbortController();
    const stream = runNotificationStream({
      signal: controller.signal,
      startSeq: 43,
      onNotification: (next) => received.push(next),
      onReset: async () => 0,
    });
    try {
      await vi.waitFor(() => expect(requests).toEqual([`GET ${url('/api/notifications/stream')}`]));
      await vi.waitFor(() => expect(received).toEqual([item]));
      expect(headers).toEqual({ authorization: `Bearer ${getAccessToken()}`, lastEventId: '43' });
    } finally {
      controller.abort();
      await stream;
    }
  });
});

describe('앱: 초대 링크', () => {
  /** 팀장이 팀 탭을 여는 데 필요한 API. 공용 흉내는 지금 출처의 주소만 받아 여기서 따로 둔다 */
  function leaderTeamTab() {
    const get = (path: string, body: Parameters<typeof HttpResponse.json>[0]) =>
      http.get(url(path), () => HttpResponse.json(body));
    server.use(
      refreshOk,
      get('/api/me', { id: 42, name: '박준하' }),
      get('/api/teams', [{ id: 7, name: '블랙홀', myRole: 'LEADER' }]),
      get('/api/teams/7', { id: 7, name: '블랙홀', description: null, leaderName: '박준하', myRole: 'LEADER' }),
      get('/api/teams/7/members', [{ accountId: 42, name: '박준하', generation: 24, role: 'LEADER' }]),
      get('/api/teams/7/join-requests', []),
      get('/api/teams/7/invite-code', { inviteCode: 'q1w2e3r4' }),
      get('/api/teams/7/practice-rooms', []),
      get('/api/notifications', { items: [], nextCursor: null }),
      get('/api/notifications/unseen', { hasNew: false }),
      http.get(
        url('/api/notifications/stream'),
        () => new HttpResponse('retry: 600000\n\n', { headers: { 'Content-Type': 'text/event-stream' } }),
      ),
    );
  }

  it('운영 웹 주소의 링크를 보여 주고, "복사"는 같은 주소를 복사한다', async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    leaderTeamTab();
    openApp('/teams/7');

    // 화면이 뜨지 않으면 어느 주소를 불렀는지 보이게 첫 요청부터 확인한다
    await vi.waitFor(() => expect(requests[0]).toBe(`POST ${url('/api/auth/app/refresh')}`));
    const group = await screen.findByRole('region', { name: '초대 링크' });
    expect(within(group).getByText(url('/invite/q1w2e3r4'))).toBeInTheDocument();
    fireEvent.click(within(group).getByRole('button', { name: '복사' }));
    expect(await screen.findByText('초대 링크를 복사했어요')).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith(url('/invite/q1w2e3r4'));
    expect(requests.filter((request) => !request.includes(` ${APP_SERVER}/`))).toEqual([]);
  });
});

describe('앱: 앱 열기', () => {
  it('운영 서버가 갱신을 401로 거절하면 로그인 화면을 보여 준다', async () => {
    server.use(http.post(url('/api/auth/app/refresh'), () => apiError('REFRESH_FAILED', 401)));
    const { router } = openApp('/');
    await vi.waitFor(() => expect(requests).toEqual([`POST ${url('/api/auth/app/refresh')}`]));
    expect(await screen.findByRole('button', { name: '카카오 로그인' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
  });

  it('운영 서버에 닿지 못하면 로그인 화면 대신 "불러오지 못했어요"를 보여 준다', async () => {
    server.use(http.post(url('/api/auth/app/refresh'), () => HttpResponse.error()));
    const { router } = openApp('/');
    expect(await screen.findByRole('heading', { name: '불러오지 못했어요' })).toBeInTheDocument();
    expect(requests).toEqual([`POST ${url('/api/auth/app/refresh')}`]);
    expect(router.state.location.pathname).toBe('/');
  });
});
