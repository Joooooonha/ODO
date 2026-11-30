import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { createAppRouter } from './router';

// 화면 주소: 각 spec의 "화면 흐름". 내비게이션: DESIGN.md 6번 "내비게이션". 화면 바탕: DESIGN.md 6번 "화면 바탕과 묶음 영역", 7번 theme-color

async function renderAt(path: string) {
  const router = createAppRouter(createMemoryHistory({ initialEntries: [path] }));
  render(<RouterProvider router={router} />);
  await router.load();
  return router;
}

describe('화면 주소마다 그 화면이 열린다', () => {
  it.each([
    ['/login', 'login'],
    ['/welcome?next=%2Fteams%2F7', 'welcome'],
    ['/invite/abc123', 'invite'],
    ['/', 'home'],
    ['/notifications', 'notifications'],
    ['/teams', 'no-team'],
    ['/teams/new', 'team-new'],
    ['/teams/7', 'team'],
    ['/teams/7/performances', 'performances'],
    ['/teams/7/performances/new', 'performance-new'],
    ['/teams/7/performances/3/videos', 'performance-videos'],
    ['/teams/7/performances/3/songs', 'performance-songs'],
    ['/teams/7/performances/3/members', 'performance-members'],
    ['/teams/7/performances/3/members/add', 'performance-members-add'],
    ['/teams/7/performances/3/videos/new', 'video-upload'],
    ['/teams/7/videos/12', 'video-detail'],
    ['/teams/7/videos/12/edit', 'video-edit'],
    ['/teams/7/videos/12/views', 'video-views'],
    ['/teams/7/schedules', 'schedules'],
    ['/teams/7/schedules/new', 'schedule-new'],
    ['/teams/7/schedules/5', 'schedule-detail'],
    ['/teams/7/schedules/5/edit', 'schedule-edit'],
    ['/teams/7/schedules/5/participants', 'schedule-participants'],
    ['/teams/7/practice-rooms', 'practice-rooms'],
    ['/teams/7/practice-rooms/new', 'practice-room-new'],
    ['/teams/7/practice-rooms/2', 'practice-room-detail'],
    ['/teams/7/practice-rooms/2/edit', 'practice-room-edit'],
  ])('%s → %s', async (path, screenId) => {
    await renderAt(path);
    expect(await screen.findByTestId(`screen-${screenId}`)).toBeInTheDocument();
  });

  it('공연 상세를 탭 없이 열면 영상 탭으로 간다(06_Performance_spec.md "처음 열면 영상 탭")', async () => {
    const router = await renderAt('/teams/7/performances/3');
    expect(await screen.findByTestId('screen-performance-videos')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/teams/7/performances/3/videos');
  });

  it.each(['/nope', '/teams/7/unknown', '/teams/7/videos'])('없는 주소 %s는 "찾을 수 없음" 화면이다', async (path) => {
    await renderAt(path);
    expect(await screen.findByTestId('screen-not-found')).toBeInTheDocument();
  });
});

describe('내비게이션을 보이는 화면', () => {
  it.each(['/login', '/welcome', '/invite/abc123'])('%s에는 하단 내비게이션도 PC 위쪽 바도 없다', async (path) => {
    await renderAt(path);
    await screen.findByTestId(/^screen-/);
    expect(screen.queryByTestId('bottom-nav')).not.toBeInTheDocument();
    expect(screen.queryByTestId('top-bar')).not.toBeInTheDocument();
  });

  it.each(['/', '/notifications', '/teams', '/teams/7', '/teams/7/performances', '/teams/7/schedules'])(
    '최상위 화면 %s에는 하단 내비게이션과 PC 위쪽 바가 함께 있다(어느 쪽이 보일지는 화면 너비가 정한다)',
    async (path) => {
      await renderAt(path);
      expect(await screen.findByTestId('bottom-nav')).toBeInTheDocument();
      expect(screen.getByTestId('top-bar')).toBeInTheDocument();
    },
  );

  it.each([
    '/teams/7/performances/3/songs',
    '/teams/7/videos/12',
    '/teams/7/schedules/5',
    '/teams/7/practice-rooms',
    '/teams/new',
  ])('하위 화면 %s에서는 하단 내비게이션을 숨기고 PC 위쪽 바는 그대로 둔다', async (path) => {
    await renderAt(path);
    expect(await screen.findByTestId('top-bar')).toBeInTheDocument();
    expect(screen.queryByTestId('bottom-nav')).not.toBeInTheDocument();
  });
});

describe('내비게이션 항목과 선택 표시', () => {
  it('항목은 홈, 공연, 일정, 알림, 팀 순서이고 지금 팀의 주소로 간다', async () => {
    await renderAt('/teams/7/performances');
    const links = within(await screen.findByTestId('bottom-nav')).getAllByRole('link');
    expect(links.map((a) => a.textContent)).toEqual(['홈', '공연', '일정', '알림', '팀']);
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      '/',
      '/teams/7/performances',
      '/teams/7/schedules',
      '/notifications',
      '/teams/7',
    ]);
  });

  it('PC 위쪽 바: 글자 항목 홈, 공연, 일정, 팀과 알림 아이콘 버튼', async () => {
    await renderAt('/teams/7/performances');
    const bar = await screen.findByTestId('top-bar');
    expect(within(bar).getByRole('link', { name: '홈' })).toHaveAttribute('href', '/');
    expect(within(bar).getByRole('link', { name: '공연' })).toHaveAttribute('href', '/teams/7/performances');
    expect(within(bar).getByRole('link', { name: '일정' })).toHaveAttribute('href', '/teams/7/schedules');
    expect(within(bar).getByRole('link', { name: '팀' })).toHaveAttribute('href', '/teams/7');
    expect(within(bar).getByRole('link', { name: '알림' })).toHaveAttribute('href', '/notifications');
  });

  it('최상위 화면에서는 그 항목 하나만 aria-current="page"다', async () => {
    await renderAt('/teams/7/schedules');
    const nav = await screen.findByTestId('bottom-nav');
    const current = within(nav)
      .getAllByRole('link')
      .filter((a) => a.hasAttribute('aria-current'));
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveTextContent('일정');
    expect(current[0]).toHaveAttribute('aria-current', 'page');
  });

  it('하위 화면에서는 PC 위쪽 바에서 속한 항목 하나만 aria-current="true"다', async () => {
    await renderAt('/teams/7/practice-rooms/2');
    const bar = await screen.findByTestId('top-bar');
    const current = within(bar)
      .getAllByRole('link')
      .filter((a) => a.hasAttribute('aria-current'));
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveAccessibleName('팀');
    expect(current[0]).toHaveAttribute('aria-current', 'true');
  });

  it('PC 알림함에서는 알림 아이콘 버튼이 선택이다', async () => {
    await renderAt('/notifications');
    const bar = await screen.findByTestId('top-bar');
    expect(within(bar).getByRole('link', { name: '알림' })).toHaveAttribute('aria-current', 'page');
  });
});

describe('PC 위쪽 바의 팀 바꾸기 자리', () => {
  it.each(['/', '/notifications'])('%s에서는 자리만 남기고 비워 둔다', async (path) => {
    await renderAt(path);
    const slot = await screen.findByTestId('team-switch-slot');
    expect(slot).toBeEmptyDOMElement();
  });

  it.each(['/teams/7', '/teams/7/performances', '/teams/7/videos/12'])(
    '%s에서는 팀 바꾸기 버튼이 있다',
    async (path) => {
      await renderAt(path);
      const slot = await screen.findByTestId('team-switch-slot');
      expect(within(slot).getByRole('button')).toBeInTheDocument();
    },
  );
});

describe('화면 바탕에 맞춘 상태 표시줄 색(theme-color)', () => {
  const themeColor = () => document.querySelector('meta[name="theme-color"]')?.getAttribute('content');

  it.each([
    ['/', '#F5F5F5'],
    ['/notifications', '#F5F5F5'],
    ['/teams/7', '#F5F5F5'],
    ['/teams/7/performances/3/songs', '#F5F5F5'],
    ['/teams/7/schedules/5/participants', '#F5F5F5'],
    ['/teams/7/videos/12/views', '#F5F5F5'],
    ['/login', '#FFFFFF'],
    ['/welcome', '#FFFFFF'],
    ['/invite/abc123', '#FFFFFF'],
    ['/teams/new', '#FFFFFF'],
    ['/teams/7/performances/3/members/add', '#FFFFFF'],
    ['/teams/7/schedules/5/edit', '#FFFFFF'],
    ['/teams/7/videos/12', '#000000'],
  ])('%s → %s', async (path, color) => {
    await renderAt(path);
    await screen.findByTestId(/^screen-/);
    expect(themeColor()).toBe(color);
  });
});
