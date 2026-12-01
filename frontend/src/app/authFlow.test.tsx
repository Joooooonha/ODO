import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import { delay, http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { createQueryClient } from '../api/queryClient';
import { getAccessToken, logout } from '../auth/session';
import { rememberTeam } from '../team/currentTeam';
import { server } from '../test/server';
import { testAccessToken } from '../test/tokens';
import { createAppRouter } from './router';

// 로그인이 필요한 화면과 지금 팀.
// 12_Account_spec.md "화면 흐름", "로그인 화면의 주소 값", "로그인 상태 (화면 쪽 규칙)", 02_TeamSpace_spec.md "지금 팀", "팀이 없을 때"

const TEAMS = [
  { id: 7, name: '블랙홀', myRole: 'LEADER' },
  { id: 9, name: '브레이킹 크루', myRole: 'MEMBER' },
];

const refreshOk = http.post('/api/auth/refresh', () =>
  HttpResponse.json({ accessToken: testAccessToken(42), expiresIn: 1800 }),
);
const refreshFail = http.post('/api/auth/refresh', () =>
  HttpResponse.json({ code: 'REFRESH_FAILED' }, { status: 401 }),
);
const teamsOk = (teams: unknown[] = TEAMS) => http.get('/api/teams', () => HttpResponse.json(teams));

async function openApp(path: string) {
  const queryClient = createQueryClient();
  const router = createAppRouter(createMemoryHistory({ initialEntries: [path] }), { requireLogin: true, queryClient });
  render(<RouterProvider router={router} />);
  return { router, queryClient };
}

const pathOf = (router: Awaited<ReturnType<typeof openApp>>['router']) =>
  router.state.location.pathname + (router.state.location.searchStr ?? '');

describe('앱을 열 때', () => {
  it('갱신에 성공하면 열려던 화면을 연다', async () => {
    server.use(refreshOk, teamsOk());
    const { router } = await openApp('/teams/7/videos/12');
    expect(await screen.findByTestId('screen-video-detail')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/teams/7/videos/12');
  });

  it('갱신이 끝날 때까지는 화면도 내비게이션도 그리지 않는다(빈 바탕)', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    server.use(
      http.post('/api/auth/refresh', async () => {
        await gate;
        return HttpResponse.json({ accessToken: testAccessToken(42), expiresIn: 1800 });
      }),
      teamsOk(),
    );
    await openApp('/teams/7/performances');
    await delay(50);
    expect(screen.queryByTestId(/^screen-/)).not.toBeInTheDocument();
    expect(screen.queryByTestId('bottom-nav')).not.toBeInTheDocument();
    expect(screen.queryByTestId('top-bar')).not.toBeInTheDocument();

    release();
    expect(await screen.findByTestId('screen-performances')).toBeInTheDocument();
  });

  it('갱신에 실패하면 로그인 화면으로 보내고 열려던 경로를 next에 기억한다', async () => {
    server.use(refreshFail);
    const { router } = await openApp('/invite/abc123');
    expect(await screen.findByTestId('screen-login')).toBeInTheDocument();
    expect(pathOf(router)).toBe('/login?next=%2Finvite%2Fabc123');
  });

  it('열려던 경로가 홈이면 next 없이 로그인 화면으로 보낸다', async () => {
    server.use(refreshFail);
    const { router } = await openApp('/');
    expect(await screen.findByTestId('screen-login')).toBeInTheDocument();
    expect(pathOf(router)).toBe('/login');
  });

  it('로그인하지 않았어도 로그인 화면은 그대로 연다', async () => {
    server.use(refreshFail);
    const { router } = await openApp('/login?error=login_failed');
    expect(await screen.findByTestId('screen-login')).toBeInTheDocument();
    expect(pathOf(router)).toBe('/login?error=login_failed');
  });

  it('이미 로그인한 사람이 로그인 화면을 열면 next로 보낸다', async () => {
    server.use(refreshOk, teamsOk());
    const { router } = await openApp('/login?next=%2Finvite%2Fabc123');
    expect(await screen.findByTestId('screen-invite')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/invite/abc123');
  });

  it('이미 로그인한 사람의 next가 검사를 통과하지 못하면 홈으로 보낸다', async () => {
    server.use(refreshOk, teamsOk());
    const { router } = await openApp('/login?next=%2F%2Fevil.com');
    expect(await screen.findByTestId('screen-home')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
  });
});

describe('쓰던 도중 로그인이 만료되면', () => {
  it('reason=expired와 지금 경로를 담아 로그인 화면으로 보낸다', async () => {
    let refreshCalls = 0;
    server.use(
      http.post('/api/auth/refresh', () => {
        refreshCalls += 1;
        return refreshCalls === 1
          ? HttpResponse.json({ accessToken: testAccessToken(42), expiresIn: 1800 })
          : HttpResponse.json({ code: 'REFRESH_FAILED' }, { status: 401 });
      }),
      http.get('/api/teams', () => HttpResponse.json({ code: 'UNAUTHENTICATED' }, { status: 401 })),
    );
    const { router } = await openApp('/teams/7/schedules');
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(pathOf(router)).toBe('/login?reason=expired&next=%2Fteams%2F7%2Fschedules');
    expect(await screen.findByTestId('screen-login')).toBeInTheDocument();
  });
});

describe('로그아웃', () => {
  it('로그인 화면으로 가고, 화면이 들고 있던 서버 데이터를 비운다', async () => {
    server.use(
      refreshOk,
      teamsOk(),
      http.post('/api/auth/logout', () => new HttpResponse(null, { status: 204 })),
    );
    const { router, queryClient } = await openApp('/teams/7');
    await screen.findByTestId('screen-team');
    await waitFor(() => expect(queryClient.getQueryData(['teams'])).toEqual(TEAMS));

    await act(() => logout());
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(pathOf(router)).toBe('/login');
    expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
    expect(getAccessToken()).toBeNull();
  });
});

describe('지금 팀', () => {
  it('팀 안의 화면에 들어가면 그 팀을 기억하고, 홈의 공연, 일정, 팀 메뉴가 그 팀으로 간다', async () => {
    server.use(refreshOk, teamsOk());
    const { router } = await openApp('/teams/9/performances');
    await screen.findByTestId('screen-performances');

    await act(() => router.navigate({ to: '/' }));
    const nav = await screen.findByTestId('bottom-nav');
    await waitFor(() =>
      expect(within(nav).getByRole('link', { name: '공연' })).toHaveAttribute('href', '/teams/9/performances'),
    );
    expect(within(nav).getByRole('link', { name: '일정' })).toHaveAttribute('href', '/teams/9/schedules');
    expect(within(nav).getByRole('link', { name: '팀' })).toHaveAttribute('href', '/teams/9');
  });

  it('기억한 팀이 내 팀 목록에 없으면 홈의 메뉴는 첫 팀으로 간다', async () => {
    rememberTeam(42, 11);
    server.use(refreshOk, teamsOk());
    await openApp('/');
    const nav = await screen.findByTestId('bottom-nav');
    await waitFor(() =>
      expect(within(nav).getByRole('link', { name: '공연' })).toHaveAttribute('href', '/teams/7/performances'),
    );
  });

  it('팀이 하나도 없으면 홈의 공연, 일정, 팀 메뉴는 "팀이 없을 때" 화면으로 간다', async () => {
    server.use(refreshOk, teamsOk([]));
    await openApp('/');
    const nav = await screen.findByTestId('bottom-nav');
    await waitFor(() => expect(within(nav).getByRole('link', { name: '공연' })).toHaveAttribute('href', '/teams'));
    expect(within(nav).getByRole('link', { name: '팀' })).toHaveAttribute('href', '/teams');
  });

  it('팀이 있는 사람이 "팀이 없을 때" 주소로 오면 기억한 팀의 팀 탭으로 보낸다', async () => {
    rememberTeam(42, 9);
    server.use(refreshOk, teamsOk());
    const { router } = await openApp('/teams');
    expect(await screen.findByTestId('screen-team')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/teams/9');
  });

  it('팀이 없는 사람은 "팀이 없을 때" 화면을 그대로 연다', async () => {
    server.use(refreshOk, teamsOk([]));
    const { router } = await openApp('/teams');
    expect(await screen.findByTestId('screen-no-team')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/teams');
  });

  it('PC 위쪽 바의 팀 바꾸기 버튼에 지금 팀 이름을 보여 준다', async () => {
    server.use(refreshOk, teamsOk());
    await openApp('/teams/7/performances');
    const slot = await screen.findByTestId('team-switch-slot');
    await waitFor(() => expect(within(slot).getByRole('button')).toHaveTextContent('블랙홀'));
  });
});
