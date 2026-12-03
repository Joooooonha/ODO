import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { logout } from '../auth/session';
import {
  eventText,
  manyNotifications,
  notification,
  notificationServer,
  type NotificationServerOptions,
} from '../test/notificationApi';
import { openApp, refreshFail, refreshOk, teamsOk } from '../test/openApp';
import { server } from '../test/server';
import { testAccessToken } from '../test/tokens';

// 11_Notification_spec.md 화면 섹션의 "열기와 새 알림 표시", "실시간 연결", 구현 쪽 "화면 쪽에 알릴 것".
// 알림 연결은 로그인한 동안 앱에 하나만 있고, 알림함 밖에서도 새 알림이 오면 알림 점을 켠다.
// 기본 알림함은 오늘 둘(43, 42), 어제 하나(41)다. 서버가 알려 주는 다시 연결 간격은 20ms, 무작위 대기는 0으로 둔다

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-27T05:00:00Z'));
  vi.spyOn(Math, 'random').mockReturnValue(0);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  setVisibility('visible');
});

/** 화면이 보이는지(앱이 앞에 있는지)를 바꾼다 */
function setVisibility(state: 'visible' | 'hidden', notify = true) {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => state === 'hidden' });
  if (notify) document.dispatchEvent(new Event('visibilitychange'));
}

async function openAt(path: string, options: NotificationServerOptions = {}) {
  server.use(refreshOk, teamsOk);
  const api = notificationServer(options);
  const app = openApp(path);
  await waitFor(() => expect(api.streams).toHaveLength(1));
  return { ...app, api };
}

const bottomNav = () => screen.getByTestId('bottom-nav');
const topBar = () => screen.getByTestId('top-bar');
const dots = () => screen.queryAllByTestId('new-dot');
const rows = () => screen.queryAllByTestId('notification');
const seqs = () => rows().map((row) => row.dataset.seq);
const goTo = (name: string) => fireEvent.click(within(bottomNav()).getByRole('link', { name: new RegExp(name) }));

describe('연결 시작', () => {
  it('앱을 열면 알림함이 아닌 화면에서도 목록 첫 페이지, 새 알림 표시, 실시간 연결을 한 번씩 부른다', async () => {
    const { api } = await openAt('/');
    expect(api.listCalls).toEqual([{ cursor: null }]);
    expect(api.unseenCalls).toBe(1);
    expect(api.streams).toHaveLength(1);
  });

  it('연결은 접근 토큰과 text/event-stream을 보내고, 처음에는 목록 맨 위의 순번(43)을 Last-Event-ID로 보낸다', async () => {
    const { api } = await openAt('/');
    expect(api.streams[0]).toMatchObject({
      authorization: `Bearer ${testAccessToken(42)}`,
      lastEventId: '43',
    });
    expect(api.streams[0]!.accept).toContain('text/event-stream');
  });

  it('알림이 없으면 Last-Event-ID는 0이다', async () => {
    const { api } = await openAt('/', { items: [] });
    expect(api.streams[0]!.lastEventId).toBe('0');
  });

  it('알림함에 들어가도 목록을 다시 부르지 않고, 앱을 열 때 받은 목록을 그대로 쓴다', async () => {
    const { api } = await openAt('/');
    goTo('알림');
    await screen.findByTestId('screen-notifications');
    expect(seqs()).toEqual(['43', '42', '41']);
    expect(api.listCalls).toHaveLength(1);
  });

  it('화면을 옮겨 다녀도 연결은 하나다', async () => {
    const { api } = await openAt('/');
    goTo('알림');
    await screen.findByTestId('screen-notifications');
    goTo('홈');
    await screen.findByTestId('screen-home');
    goTo('팀');
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(api.streamAttempts).toBe(1);
    expect(api.streams.every((stream) => !stream.aborted)).toBe(true);
  });

  it('로그인하지 않았으면 알림을 부르지도 연결하지도 않는다', async () => {
    server.use(refreshFail);
    const api = notificationServer();
    openApp('/');
    await screen.findByTestId('screen-login');
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(api.listCalls).toHaveLength(0);
    expect(api.unseenCalls).toBe(0);
    expect(api.streamAttempts).toBe(0);
  });

  it('로그아웃하면 연결을 끊는다', async () => {
    server.use(http.post('/api/auth/logout', () => new HttpResponse(null, { status: 204 })));
    const { api } = await openAt('/');
    await act(() => logout());
    await waitFor(() => expect(api.streams[0]!.aborted).toBe(true));
  });
});

describe('새 알림 점', () => {
  it('새 알림 표시가 true면 하단 내비게이션의 알림 항목과 PC의 알림 버튼에 점을 켜고, "새 알림 있음"을 읽어 준다', async () => {
    await openAt('/', { hasNew: true });
    await waitFor(() => expect(within(bottomNav()).getByTestId('new-dot')).toBeInTheDocument());
    expect(within(topBar()).getByTestId('new-dot')).toBeInTheDocument();
    expect(within(bottomNav()).getByRole('link', { name: /새 알림 있음/ })).toBeInTheDocument();
    expect(within(topBar()).getByRole('link', { name: /새 알림 있음/ })).toBeInTheDocument();
  });

  it('false면 점이 없다', async () => {
    await openAt('/', { hasNew: false });
    await waitFor(() => expect(within(bottomNav()).getByRole('link', { name: '알림' })).toBeInTheDocument());
    expect(dots()).toHaveLength(0);
  });

  it('알림함이 아닌 화면에 있을 때 실시간으로 새 알림이 오면 점을 켠다', async () => {
    const { api } = await openAt('/', { hasNew: false });
    await waitFor(() => expect(api.unseenCalls).toBe(1));
    expect(dots()).toHaveLength(0);
    act(() => api.push(notification(44)));
    await waitFor(() => expect(within(bottomNav()).getByTestId('new-dot')).toBeInTheDocument());
    expect(within(topBar()).getByTestId('new-dot')).toBeInTheDocument();
  });

  it('알림함이 아닌 화면에서 받은 알림은 목록에 들어 있어, 알림함에 들어가면 다시 부르지 않고 맨 위에 보인다', async () => {
    const { api } = await openAt('/');
    act(() => api.push(notification(44, { type: 'SCHEDULE_DELETED' })));
    await waitFor(() => expect(dots().length).toBeGreaterThan(0));
    goTo('알림');
    await screen.findByTestId('screen-notifications');
    expect(seqs()).toEqual(['44', '43', '42', '41']);
    expect(api.listCalls).toHaveLength(1);
  });

  it('알림함에 들어가면 점을 끄고, 화면에 보인 맨 위 순번(새로 받은 44)으로 "열었다"를 보낸다', async () => {
    const { api } = await openAt('/', { hasNew: true });
    await waitFor(() => expect(dots().length).toBeGreaterThan(0));
    act(() => api.push(notification(44)));
    goTo('알림');
    await waitFor(() => expect(dots()).toHaveLength(0));
    await waitFor(() => expect(api.opened.at(-1)).toBe(44));
  });

  it('알림함을 보고 있는 동안 온 알림은 점을 켜지 않는다', async () => {
    const { api } = await openAt('/notifications');
    await screen.findAllByTestId('notification');
    act(() => api.push(notification(44)));
    await waitFor(() => expect(rows()).toHaveLength(4));
    expect(dots()).toHaveLength(0);
  });

  it('알림함을 나간 뒤에 온 알림은 점을 켠다', async () => {
    const { api } = await openAt('/notifications');
    await screen.findAllByTestId('notification');
    goTo('홈');
    await screen.findByTestId('screen-home');
    act(() => api.push(notification(44)));
    await waitFor(() => expect(dots().length).toBeGreaterThan(0));
  });
});

describe('알림함이 열려 있는 동안', () => {
  it('새 알림은 맨 위에 붙는다. 그날의 묶음이 없으면 "오늘" 묶음을 맨 위에 새로 만든다', async () => {
    const { api } = await openAt('/notifications', {
      items: [notification(41, { createdAt: '2026-11-26T11:00:00Z' })],
    });
    await screen.findAllByTestId('notification');
    act(() => api.push(notification(42)));
    await waitFor(() => expect(seqs()).toEqual(['42', '41']));
    expect(screen.getAllByRole('heading', { level: 2 }).map((node) => node.textContent)).toEqual(['오늘', '어제']);
  });

  it('붙을 때마다 그 순번으로 "열었다"를 다시 보낸다', async () => {
    const { api } = await openAt('/notifications');
    await waitFor(() => expect(api.opened).toEqual([43]));
    act(() => api.push(notification(44)));
    await waitFor(() => expect(api.opened).toEqual([43, 44]));
    act(() => api.push(notification(45)));
    await waitFor(() => expect(api.opened).toEqual([43, 44, 45]));
  });

  it('이미 가진 순번의 알림이 다시 오면 무시한다(목록에도, "열었다"에도 한 번만)', async () => {
    const { api } = await openAt('/notifications');
    const item = notification(44);
    act(() => api.push(item));
    await waitFor(() => expect(rows()).toHaveLength(4));
    act(() => api.pushAgain(item));
    act(() => api.pushAgain(notification(43)));
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(seqs()).toEqual(['44', '43', '42', '41']);
    expect(api.opened).toEqual([43, 44]);
  });

  it('화면이 모르는 type이 와도 깨지지 않고 "새 알림이 있어요"로 보인다', async () => {
    const { api } = await openAt('/notifications');
    act(() =>
      api.push(
        notification(44, { type: 'HOMEWORK_ASSIGNED', target: { type: 'X', id: 1, name: null, deleted: false } }),
      ),
    );
    await waitFor(() => expect(rows()).toHaveLength(4));
    expect(within(rows()[0]!).getByTestId('notification-text')).toHaveTextContent('새 알림이 있어요');
  });

  it('비우는 요청이 가는 사이에 온 알림(맨 위 순번보다 큰 것)은 남는다', async () => {
    let release: () => void = () => {};
    const { api } = await openAt('/notifications', {
      clearResponse: () =>
        new Promise<Response>((resolve) => {
          release = () => resolve(new HttpResponse(null, { status: 204 }));
        }),
    });
    await screen.findAllByTestId('notification');
    fireEvent.click(screen.getByRole('button', { name: '비우기' }));
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: '비우기' }));
    await waitFor(() => expect(api.cleared).toEqual([43]));
    act(() => api.push(notification(100)));
    await waitFor(() => expect(seqs()).toContain('100'));
    release();
    await waitFor(() => expect(seqs()).toEqual(['100']));
  });
});

describe('"열었다"는 화면이 보일 때만 보낸다(document.visibilityState)', () => {
  it('알림함을 띄워 둔 채 앱이 뒤로 가 있는 사이에 온 알림은 보내지 않고, 화면이 다시 보일 때 그 순번으로 보낸다', async () => {
    const { api } = await openAt('/notifications');
    await waitFor(() => expect(api.opened).toEqual([43]));
    setVisibility('hidden');
    act(() => api.push(notification(44)));
    await waitFor(() => expect(rows()).toHaveLength(4));
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(api.opened).toEqual([43]);
    setVisibility('visible');
    await waitFor(() => expect(api.opened).toEqual([43, 44]));
    expect(dots()).toHaveLength(0);
  });

  it('숨겨진 채로 알림함을 열었으면 첫 "열었다"도 화면이 보일 때 보낸다', async () => {
    setVisibility('hidden', false);
    const { api } = await openAt('/notifications');
    await screen.findAllByTestId('notification');
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(api.opened).toEqual([]);
    setVisibility('visible');
    await waitFor(() => expect(api.opened).toEqual([43]));
  });

  it('다시 보여도 보낼 것이 없으면(이미 보낸 순번) 다시 보내지 않는다', async () => {
    const { api } = await openAt('/notifications');
    await waitFor(() => expect(api.opened).toEqual([43]));
    setVisibility('hidden');
    setVisibility('visible');
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(api.opened).toEqual([43]);
  });

  it('알림함이 아닌 화면에서는 화면이 다시 보여도 "열었다"를 보내지 않는다', async () => {
    const { api } = await openAt('/');
    setVisibility('hidden');
    act(() => api.push(notification(44)));
    setVisibility('visible');
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(api.opened).toEqual([]);
  });
});

describe('연결이 끊기고 다시 연결', () => {
  it('서버가 연결을 닫으면 서버가 알려 준 간격 뒤에 다시 연결하고, 마지막으로 받은 순번을 Last-Event-ID로 보낸다', async () => {
    const { api } = await openAt('/notifications');
    act(() => api.push(notification(44)));
    await waitFor(() => expect(rows()).toHaveLength(4));
    act(() => api.close());
    await waitFor(() => expect(api.streams).toHaveLength(2));
    expect(api.streams[1]!.lastEventId).toBe('44');
  });

  it('받은 알림이 없으면 처음 보낸 순번을 그대로 보낸다', async () => {
    const { api } = await openAt('/');
    act(() => api.close());
    await waitFor(() => expect(api.streams).toHaveLength(2));
    expect(api.streams[1]!.lastEventId).toBe('43');
  });

  it('다시 연결한 뒤에 온 알림도 받는다', async () => {
    const { api } = await openAt('/notifications');
    act(() => api.close());
    await waitFor(() => expect(api.streams).toHaveLength(2));
    act(() => api.push(notification(44)));
    await waitFor(() => expect(rows()).toHaveLength(4));
  });

  it('다시 연결하는 동안에는 아무것도 표시하지 않는다(오류 안내도 토스트도 없다)', async () => {
    const { api } = await openAt('/notifications');
    await screen.findAllByTestId('notification');
    act(() => api.close());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByText(/연결/)).not.toBeInTheDocument();
    await waitFor(() => expect(api.streams).toHaveLength(2));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByText(/연결/)).not.toBeInTheDocument();
  });

  it('연결하려는데 서버가 일시적으로 거절해도(503) 조용히 다시 시도한다', async () => {
    const { api } = await openAt('/', { streamStatuses: [503] });
    expect(api.streamAttempts).toBe(2);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('연결 요청이 401이면 접근 토큰을 갱신하고 다시 연결한다', async () => {
    let refreshes = 0;
    server.use(
      http.post('/api/auth/refresh', () => {
        refreshes += 1;
        return HttpResponse.json({ accessToken: testAccessToken(42), expiresIn: 1800 });
      }),
      teamsOk,
    );
    const api = notificationServer({ streamStatuses: [401] });
    openApp('/');
    await waitFor(() => expect(api.streams).toHaveLength(1));
    expect(api.streamAttempts).toBe(2);
    expect(refreshes).toBeGreaterThanOrEqual(2);
  });

  it('연결 요청이 401인데 갱신이 503이면 바로 다시 연결하지 않고, 간격을 두 배씩 늘려 가며 다시 시도한다(PR 46 리뷰)', async () => {
    let refreshes = 0;
    let streamRequests = 0;
    server.use(
      http.post('/api/auth/refresh', () => {
        refreshes += 1;
        // 앱을 열 때의 첫 갱신만 성공한다
        return refreshes === 1
          ? HttpResponse.json({ accessToken: testAccessToken(42), expiresIn: 1800 })
          : HttpResponse.json({ code: 'SERVER_BUSY' }, { status: 503 });
      }),
      teamsOk,
    );
    notificationServer();
    server.use(
      http.get('/api/notifications/stream', () => {
        streamRequests += 1;
        return HttpResponse.json({ code: 'UNAUTHORIZED' }, { status: 401 });
      }),
    );
    openApp('/');
    await waitFor(() => expect(streamRequests).toBe(1));
    // 첫 연결(0초), 약 0.5초 뒤, 약 1.5초 뒤처럼 간격이 늘어난다. 1.2초 동안은 3번 안쪽이다
    await new Promise((resolve) => setTimeout(resolve, 1_200));
    expect(streamRequests).toBeGreaterThanOrEqual(2);
    expect(streamRequests).toBeLessThanOrEqual(3);
    expect(refreshes).toBeLessThanOrEqual(4);
  });

  it('reset을 받으면 목록을 처음부터 다시 읽고, 새 맨 위 순번으로 다시 연결한다', async () => {
    const { api } = await openAt('/notifications');
    await screen.findAllByTestId('notification');
    api.items.unshift(notification(60));
    act(() => api.reset());
    await waitFor(() => expect(api.streams).toHaveLength(2));
    expect(api.listCalls).toEqual([{ cursor: null }, { cursor: null }]);
    expect(api.streams[1]!.lastEventId).toBe('60');
    await waitFor(() => expect(seqs()).toEqual(['60', '43', '42', '41']));
  });

  it('reset 뒤에는 이어 붙였던 옛 페이지를 버리고 첫 페이지부터 보여 준다', async () => {
    const { api } = await openAt('/notifications', { items: manyNotifications(25) });
    await screen.findAllByTestId('notification');
    act(() => api.reset());
    await waitFor(() => expect(api.streams).toHaveLength(2));
    await waitFor(() => expect(api.listCalls).toHaveLength(2));
    await waitFor(() => expect(rows()).toHaveLength(20));
  });
});

describe('이벤트 읽기', () => {
  const insideFirstHangul = (bytes: Uint8Array) => {
    const first = bytes.findIndex((byte) => byte >= 0x80);
    // 한글 한 글자는 3바이트다. 첫 글자의 가운데와 다음 글자의 가운데에서 자른다
    return [first + 1, first + 5];
  };
  const hangulItem = notification(44, { team: { id: 7, name: '블랙홀' }, actor: { accountId: 50, name: '김서연' } });

  it('한글이 청크 경계에서 잘려도 깨지지 않는다(글자의 중간 바이트에서 자른다)', async () => {
    const { api } = await openAt('/notifications');
    await screen.findAllByTestId('notification');
    await act(() => api.pushInChunks(hangulItem, insideFirstHangul));
    await waitFor(() => expect(rows()).toHaveLength(4));
    expect(within(rows()[0]!).getByTestId('notification-meta')).toHaveTextContent('블랙홀 · 김서연');
  });

  it('한 이벤트가 청크 여러 개로 나뉘어 와도 하나로 읽는다(JSON 가운데에서 자른다)', async () => {
    const { api } = await openAt('/notifications');
    await screen.findAllByTestId('notification');
    await act(() =>
      api.pushInChunks(notification(44), (bytes) => [10, 40, Math.floor(bytes.length / 2), bytes.length - 3]),
    );
    await waitFor(() => expect(rows()).toHaveLength(4));
  });

  it('줄바꿈이 CRLF(\\r\\n)여도 읽는다', async () => {
    const { api } = await openAt('/notifications');
    await screen.findAllByTestId('notification');
    act(() => api.pushWithNewline(notification(44), '\r\n'));
    await waitFor(() => expect(rows()).toHaveLength(4));
  });

  it('줄바꿈이 CR(\\r) 하나여도 읽는다', async () => {
    const { api } = await openAt('/notifications');
    await screen.findAllByTestId('notification');
    act(() => api.pushWithNewline(notification(44), '\r'));
    await waitFor(() => expect(rows()).toHaveLength(4));
  });

  it('data가 여러 줄이어도 줄을 이어 하나의 JSON으로 읽는다', async () => {
    const { api } = await openAt('/notifications');
    await screen.findAllByTestId('notification');
    const lines = JSON.stringify(notification(44), null, 2).split('\n');
    act(() => api.pushRaw(`id: 44\nevent: notification\n${lines.map((line) => `data: ${line}`).join('\n')}\n\n`));
    await waitFor(() => expect(rows()).toHaveLength(4));
    expect(seqs()[0]).toBe('44');
  });

  it('빈 신호(":")와 모르는 이벤트 이름은 무시한다', async () => {
    const { api } = await openAt('/notifications');
    await screen.findAllByTestId('notification');
    act(() => api.pushRaw(':\n\nevent: ping\ndata: hello\n\n:\n\n'));
    act(() => api.push(notification(44)));
    await waitFor(() => expect(rows()).toHaveLength(4));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('한 덩어리에 이벤트가 둘 들어 있어도 둘 다 읽는다', async () => {
    const { api } = await openAt('/notifications');
    await screen.findAllByTestId('notification');
    act(() => api.pushRaw(eventText(notification(44)) + eventText(notification(45))));
    await waitFor(() => expect(seqs()).toEqual(['45', '44', '43', '42', '41']));
  });
});
