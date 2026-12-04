import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { openApp, refreshOk } from '../test/openApp';
import { server } from '../test/server';
import { PENDING_REQUEST, teamServer } from '../test/teamApi';

// 02_TeamSpace_spec.md 화면 섹션의 "팀 목록 카드", "지금 팀", DESIGN.md "팀 바꾸기 자리".
// 휴대폰 상단 바와 PC 위쪽 바에 각각 버튼이 있다(어느 쪽이 보일지는 화면 너비가 정한다). 두 버튼 모두 상자가 늘어난 팀 목록 카드를 연다

const TEAMS = [
  { id: 7, name: '블랙홀', myRole: 'LEADER' as const },
  { id: 9, name: '브레이킹 크루', myRole: 'MEMBER' as const },
];

async function openAt(path: string, options: Parameters<typeof teamServer>[0] = { teams: TEAMS }) {
  server.use(refreshOk);
  const api = teamServer(options);
  const app = openApp(path);
  await screen.findByTestId(/^screen-/);
  return { ...app, api };
}

// 두 버튼의 화면 읽기 이름은 같다("팀 스페이스 블랙홀, 팀 바꾸기"). 위치로 구분한다: 휴대폰은 상단 바, PC는 위쪽 바의 팀 바꾸기 자리
const triggerName = (name: string) => `팀 스페이스 ${name}, 팀 바꾸기`;
const mobileTrigger = async (name = '블랙홀') =>
  within(await screen.findByTestId('team-bar')).findByRole('button', { name: triggerName(name) });
const desktopTrigger = async (name = '블랙홀') =>
  within(await screen.findByTestId('team-switch-slot')).findByRole('button', { name: triggerName(name) });

async function openSheet(path = '/teams/7/schedules', options?: Parameters<typeof teamServer>[0]) {
  const opened = await openAt(path, options);
  fireEvent.click(await mobileTrigger());
  const sheet = await screen.findByRole('dialog', { name: '팀 바꾸기' });
  return { ...opened, sheet };
}

describe('휴대폰의 상단 바', () => {
  it.each(['/teams/7', '/teams/7/performances', '/teams/7/schedules'])(
    '최상위 화면 %s에는 팀 이름과 꺾쇠가 있는 팀 바꾸기 버튼이 있다',
    async (path) => {
      await openAt(path);
      const bar = await screen.findByTestId('team-bar');
      expect(within(bar).getByText('블랙홀')).toBeInTheDocument();
      expect(within(bar).getByRole('button', { name: '팀 스페이스 블랙홀, 팀 바꾸기' })).toHaveAttribute(
        'aria-haspopup',
        'dialog',
      );
    },
  );

  it('팀이 하나뿐이어도 팀 바꾸기를 보인다("팀 만들기"가 거기 있다)', async () => {
    await openAt('/teams/7/performances', { teams: [TEAMS[0]!] });
    expect(await mobileTrigger()).toBeInTheDocument();
  });

  it.each([
    '/',
    '/notifications',
    '/teams',
    '/teams/new',
    '/teams/7/videos/12',
    '/teams/7/schedules/5',
    '/login',
    '/welcome',
  ])(
    '%s에는 상단 바가 없다(홈과 알림함은 모든 팀을 모아 보여 주고, 하위 화면에는 뒤로 상단 바가 있다)',
    async (path) => {
      // 팀이 있는 사람이 /teams로 오면 팀 탭으로 가므로, 이 주소는 팀이 없는 사람으로 연다(팀이 없을 때 화면)
      const { router } = await openAt(path, path === '/teams' ? { teams: [] } : undefined);
      expect(screen.queryByTestId('team-bar')).not.toBeInTheDocument();
      // 아무것도 안 그려서 통과하는 것이 아님을 확인한다: 최상위 화면으로 가면 상단 바가 나타난다
      await act(async () => void router.navigate({ href: '/teams/7/schedules' }));
      expect(await screen.findByTestId('team-bar')).toBeInTheDocument();
    },
  );
});

describe('팀 목록 카드(휴대폰)', () => {
  it('"팀 바꾸기" 카드에 내 팀 목록(팀장 칩, 지금 팀 체크)과 "팀 만들기"를 보여 준다', async () => {
    const { sheet } = await openSheet();
    const rows = within(sheet).getAllByRole('button', { name: /^(블랙홀|브레이킹 크루)/ });
    expect(rows.map((row) => row.textContent)).toEqual(['블랙홀팀장', '브레이킹 크루']);
    expect(within(rows[0]!).getByTestId('current-team-check')).toBeInTheDocument();
    expect(rows[0]).toHaveAttribute('aria-current', 'true');
    expect(within(rows[1]!).queryByTestId('current-team-check')).not.toBeInTheDocument();
    expect(rows[1]).not.toHaveAttribute('aria-current');
    const create = within(sheet).getByRole('link', { name: '팀 만들기' });
    expect(create).toHaveAttribute('href', '/teams/new');
  });

  it('대기 중인 입장 요청이 없으면 그 묶음 머리글이 없다', async () => {
    const { sheet } = await openSheet();
    await within(sheet).findByRole('link', { name: '팀 만들기' });
    expect(within(sheet).queryByRole('heading', { name: '대기 중인 입장 요청' })).not.toBeInTheDocument();
  });

  it('대기 중인 입장 요청은 머리글 아래에 팀 이름과 "취소"로 보여 준다', async () => {
    const { sheet } = await openSheet('/teams/7/schedules', { teams: TEAMS, requests: [PENDING_REQUEST] });
    expect(await within(sheet).findByRole('heading', { name: '대기 중인 입장 요청' })).toBeInTheDocument();
    const cancel = within(sheet).getByRole('button', { name: '브레이킹 크루 입장 요청 취소' });
    expect(cancel).toHaveAttribute('data-size', 'small');
  });

  it('요청 "취소"는 확인 없이 취소하고, 행을 빼며 토스트를 띄운다', async () => {
    const { sheet, api } = await openSheet('/teams/7/schedules', { teams: TEAMS, requests: [PENDING_REQUEST] });
    fireEvent.click(await within(sheet).findByRole('button', { name: '브레이킹 크루 입장 요청 취소' }));
    expect(await screen.findByText('입장 요청을 취소했어요')).toBeInTheDocument();
    await waitFor(() =>
      expect(within(sheet).queryByRole('button', { name: '브레이킹 크루 입장 요청 취소' })).not.toBeInTheDocument(),
    );
    expect(api.calls).toEqual(['DELETE /api/join-requests/31']);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: '팀 바꾸기' })).toBeInTheDocument();
  });

  it('요청 목록을 불러오지 못해도 팀 목록과 "팀 만들기"는 쓸 수 있고, 그 자리에서 다시 불러올 수 있다', async () => {
    const { sheet } = await openSheet();
    server.use(http.get('/api/join-requests/me', () => HttpResponse.json({ code: 'INTERNAL' }, { status: 500 })));
    // 카드를 연 뒤에 실패하게 바꿨으니, 닫았다 다시 열어 새로 불러오게 한다
    fireEvent.click(within(sheet).getByRole('button', { name: '팀 스페이스 블랙홀, 닫기' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    fireEvent.click(await mobileTrigger());
    const again = await screen.findByRole('dialog', { name: '팀 바꾸기' });
    expect(await within(again).findByRole('button', { name: '다시 불러오기' })).toBeInTheDocument();
    expect(within(again).getByRole('button', { name: /브레이킹 크루/ })).toBeInTheDocument();
    expect(within(again).getByRole('link', { name: '팀 만들기' })).toBeInTheDocument();
  });

  it('"팀 만들기"를 누르면 카드를 닫고 팀 만들기 화면으로 간다', async () => {
    const { sheet, router } = await openSheet();
    fireEvent.click(within(sheet).getByRole('link', { name: '팀 만들기' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/teams/new'));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '팀 바꾸기' })).not.toBeInTheDocument());
  });
});

describe('팀을 바꿀 때의 이동', () => {
  it.each([
    ['/teams/7/schedules', '/teams/9/schedules'],
    ['/teams/7/performances', '/teams/9/performances'],
    ['/teams/7', '/teams/9'],
  ])('최상위 화면 %s에서는 같은 탭의 새 팀 화면 %s로 간다', async (from, to) => {
    const { sheet, router } = await openSheet(from);
    fireEvent.click(within(sheet).getByRole('button', { name: /브레이킹 크루/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe(to));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '팀 바꾸기' })).not.toBeInTheDocument());
  });

  it('바꾼 팀의 이름이 상단 바에 보이고, 그 팀을 이 기기에 기억한다', async () => {
    const { sheet } = await openSheet('/teams/7/schedules');
    fireEvent.click(within(sheet).getByRole('button', { name: /브레이킹 크루/ }));
    expect(await mobileTrigger('브레이킹 크루')).toBeInTheDocument();
    expect(localStorage.getItem('odo.lastTeam.42')).toBe('9');
  });

  it.each([
    ['/teams/7/performances/3/songs', '/teams/9/performances'],
    ['/teams/7/videos/12', '/teams/9/performances'],
    ['/teams/7/schedules/5', '/teams/9/schedules'],
    ['/teams/7/practice-rooms', '/teams/9'],
  ])('하위 화면 %s에서는 지금 탭의 최상위 화면 %s로 간다(PC 위쪽 바에서)', async (from, to) => {
    const { router } = await openAt(from);
    fireEvent.click(await desktopTrigger());
    fireEvent.click(await screen.findByRole('button', { name: /브레이킹 크루/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe(to));
  });

  it('지금 팀을 고르면 이동하지 않고 닫기만 한다', async () => {
    const { sheet, router } = await openSheet('/teams/7/schedules');
    fireEvent.click(within(sheet).getByRole('button', { name: /^블랙홀/ }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '팀 바꾸기' })).not.toBeInTheDocument());
    expect(router.state.location.pathname).toBe('/teams/7/schedules');
  });
});

describe('팀 목록 카드(PC)', () => {
  it('위쪽 바의 상자를 누르면 시트가 아니라 팀 목록 카드로, 같은 내용을 보여 준다', async () => {
    await openAt('/teams/7/schedules', { teams: TEAMS, requests: [PENDING_REQUEST] });
    fireEvent.click(await desktopTrigger());
    const popover = await screen.findByRole('dialog', { name: '팀 바꾸기' });
    expect(screen.getByTestId('team-switch-popover')).toBe(popover);
    expect(screen.queryByTestId('sheet-handle')).not.toBeInTheDocument();
    expect(within(popover).getByRole('button', { name: /^블랙홀/ })).toHaveAttribute('aria-current', 'true');
    expect(within(popover).getByRole('button', { name: /브레이킹 크루/ })).toBeInTheDocument();
    expect(await within(popover).findByRole('heading', { name: '대기 중인 입장 요청' })).toBeInTheDocument();
    expect(within(popover).getByRole('link', { name: '팀 만들기' })).toHaveAttribute('href', '/teams/new');
  });

  it('팀을 고르면 이동하고 카드를 닫는다', async () => {
    const { router } = await openAt('/teams/7/schedules');
    fireEvent.click(await desktopTrigger());
    fireEvent.click(await screen.findByRole('button', { name: /브레이킹 크루/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/teams/9/schedules'));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '팀 바꾸기' })).not.toBeInTheDocument());
  });

  it('Esc를 누르면 아무것도 하지 않고 닫힌다', async () => {
    const { router } = await openAt('/teams/7/schedules');
    fireEvent.click(await desktopTrigger());
    const popover = await screen.findByRole('dialog', { name: '팀 바꾸기' });
    fireEvent.keyDown(popover, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '팀 바꾸기' })).not.toBeInTheDocument());
    expect(router.state.location.pathname).toBe('/teams/7/schedules');
  });
});

describe('팀 바꾸기 상자와 카드의 여닫기', () => {
  it.each([
    ['휴대폰 상단 바', mobileTrigger],
    ['PC 위쪽 바', desktopTrigger],
  ])('%s의 닫힌 상자에 "팀 스페이스"와 팀 이름이 보인다', async (_, findTrigger) => {
    await openAt('/teams/7/schedules');
    const trigger = await findTrigger();
    expect(within(trigger).getByText('팀 스페이스')).toBeInTheDocument();
    expect(within(trigger).getByText('블랙홀')).toBeInTheDocument();
  });

  async function openCard() {
    const opened = await openAt('/teams/7/schedules');
    const trigger = await mobileTrigger();
    fireEvent.click(trigger);
    const card = await screen.findByTestId('team-switch-popover');
    return { ...opened, trigger, card };
  }

  it('휴대폰에서 상자를 누르면 시트 손잡이 없이 카드가 열리고, 머리글에 "팀 스페이스"와 지금 팀 이름이 남는다', async () => {
    const { card } = await openCard();
    expect(screen.queryByTestId('sheet-handle')).not.toBeInTheDocument();
    expect(card).toHaveAccessibleName('팀 바꾸기');
    const header = within(card).getByRole('button', { name: '팀 스페이스 블랙홀, 닫기' });
    expect(within(header).getByText('팀 스페이스')).toBeInTheDocument();
    expect(within(header).getByText('블랙홀')).toBeInTheDocument();
  });

  it.each([
    [
      '머리글 "닫기"를 누르면',
      (card: HTMLElement) => fireEvent.click(within(card).getByRole('button', { name: '팀 스페이스 블랙홀, 닫기' })),
    ],
    [
      '바깥(어두운 배경)을 누르면',
      () => {
        const backdrop = screen.getByTestId('team-switch-backdrop');
        fireEvent.pointerDown(backdrop, { pointerType: 'mouse', button: 0 });
        fireEvent.mouseDown(backdrop, { button: 0 });
        fireEvent.pointerUp(backdrop, { pointerType: 'mouse', button: 0 });
        fireEvent.mouseUp(backdrop, { button: 0 });
        fireEvent.click(backdrop, { button: 0 });
      },
    ],
    ['Esc를 누르면', (card: HTMLElement) => fireEvent.keyDown(card, { key: 'Escape' })],
  ])('%s 닫히고, 이동하지 않으며, 포커스가 상자로 돌아온다', async (_, close) => {
    const { router, trigger, card } = await openCard();
    close(card);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '팀 바꾸기' })).not.toBeInTheDocument());
    await waitFor(() => expect(trigger).toHaveFocus());
    expect(router.state.location.pathname).toBe('/teams/7/schedules');
  });
});
