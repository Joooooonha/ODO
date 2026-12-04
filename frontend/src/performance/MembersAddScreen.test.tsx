import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { openApp, refreshOk } from '../test/openApp';
import { ROSTER, TEAM_MEMBERS, performanceServer } from '../test/performanceApi';
import { server } from '../test/server';

// 06_Performance_spec.md 화면 섹션의 "명단에 추가", "상태별 화면". API: POST /api/performances/{performanceId}/members

/** 팀원 박준하(팀장), 김서연, 이도윤 중 명단(ROSTER)에 없는 사람은 이도윤뿐이다. 명단에 김서연을 빼서 둘이 남게 한다 */
const SMALL_ROSTER = ROSTER.slice(0, 1).map((member) => ({ ...member }));

async function openAdd(options: Parameters<typeof performanceServer>[0] = {}) {
  server.use(refreshOk);
  const api = performanceServer({ roster: SMALL_ROSTER, members: TEAM_MEMBERS, ...options });
  const app = openApp('/teams/7/performances/3/members/add');
  await screen.findByRole('heading', { level: 1, name: '명단에 추가' });
  await screen.findByRole('checkbox', { name: '23기 김서연 명단에 넣기' });
  return { ...app, api };
}

const picked = (label: string) => screen.getByRole('checkbox', { name: `${label} 명단에 넣기` });
const director = (label: string) => screen.getByRole('checkbox', { name: `${label} 디렉터` });
const submit = () => fireEvent.click(screen.getByRole('button', { name: /명 추가$/ }));

describe('명단에 추가: 화면', () => {
  it('상단 바의 뒤로와 제목, 지금 명단에 없는 팀원만 행으로 보여 준다(공연 만들기와 같은 행 모양)', async () => {
    await openAdd();
    expect(screen.getByTestId('screen-performance-members-add')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '뒤로' })).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: /박준하/ })).not.toBeInTheDocument(); // 이미 명단에 있음
    expect(picked('23기 김서연')).not.toBeChecked();
    expect(picked('이도윤')).not.toBeChecked();
    expect(director('23기 김서연')).toBeDisabled();
    expect(screen.getAllByTestId('avatar')).toHaveLength(2);
  });

  it('"디렉터" 글자는 체크박스의 라벨이다. 눌러도 바뀌고, 명단에 넣지 않은 사람은 눌러도 바뀌지 않는다', async () => {
    await openAdd();
    const labelOf = (checkbox: HTMLElement) => within(checkbox.parentElement!).getByText('디렉터');
    const label = labelOf(director('이도윤'));
    expect(label.tagName).toBe('LABEL');
    expect(label).toHaveAttribute('for', director('이도윤').id);
    fireEvent.click(labelOf(director('이도윤'))); // 명단에 넣지 않았다
    expect(director('이도윤')).not.toBeChecked();
    fireEvent.click(picked('이도윤'));
    fireEvent.click(labelOf(director('이도윤')));
    expect(director('이도윤')).toBeChecked();
  });

  it('아래 고정 주요 버튼은 고른 인원을 넣은 "N명 추가"다', async () => {
    await openAdd();
    expect(screen.getByRole('button', { name: '0명 추가' })).toHaveAttribute('data-variant', 'primary');
    fireEvent.click(picked('23기 김서연'));
    expect(screen.getByRole('button', { name: '1명 추가' })).toBeInTheDocument();
    fireEvent.click(picked('이도윤'));
    expect(screen.getByRole('button', { name: '2명 추가' })).toBeInTheDocument();
  });

  it('아무도 고르지 않고 누르면 "추가할 사람을 골라 주세요"를 보여 주고 보내지 않는다', async () => {
    const { api } = await openAdd();
    submit();
    expect(await screen.findByRole('alert')).toHaveTextContent('추가할 사람을 골라 주세요');
    expect(api.bodies).toEqual([]);
  });

  it('팀장이 아니면 열 수 없다고 알리고 명단 탭으로 가는 버튼을 둔다', async () => {
    server.use(refreshOk);
    performanceServer({ myRole: 'MEMBER', roster: SMALL_ROSTER });
    openApp('/teams/7/performances/3/members/add');
    expect(await screen.findByRole('heading', { name: '명단은 팀장만 추가할 수 있어요' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '명단으로' })).toHaveAttribute('href', '/teams/7/performances/3/members');
  });

  it('더할 사람이 없으면 "팀원이 모두 명단에 있어요"를 보여 주고 버튼을 두지 않는다', async () => {
    server.use(refreshOk);
    performanceServer({ roster: TEAM_MEMBERS.map((m) => ({ ...m, role: 'MEMBER' as const })) });
    openApp('/teams/7/performances/3/members/add');
    expect(await screen.findByText('팀원이 모두 명단에 있어요')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /명 추가$/ })).not.toBeInTheDocument();
  });
});

describe('명단에 추가: 보내기', () => {
  it('고른 사람과 역할을 한 번에 보내고, 명단 탭으로 가며 토스트를 띄운다', async () => {
    const { api, router } = await openAdd();
    fireEvent.click(picked('23기 김서연'));
    fireEvent.click(director('23기 김서연'));
    fireEvent.click(picked('이도윤'));
    submit();
    expect(await screen.findByTestId('screen-performance-members')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/teams/7/performances/3/members');
    expect(api.bodies).toEqual([
      {
        members: [
          { accountId: 50, role: 'DIRECTOR' },
          { accountId: 51, role: 'MEMBER' },
        ],
      },
    ]);
    expect(screen.getByText('2명을 추가했어요')).toBeInTheDocument();
    expect(await screen.findByRole('region', { name: /^디렉터 2/ })).toBeInTheDocument();
  });

  it('그사이 명단이 바뀌었다는 응답(409)이면 알리고 목록을 다시 불러온다', async () => {
    const { api } = await openAdd({
      addMembersResponse: () => HttpResponse.json({ code: 'ALREADY_IN_PERFORMANCE' }, { status: 409 }),
    });
    fireEvent.click(picked('23기 김서연'));
    api.roster = [...api.roster, { accountId: 50, name: '김서연', generation: 23, role: 'MEMBER' }];
    submit();
    expect(await screen.findByRole('alert')).toHaveTextContent('그사이 명단이 바뀌었어요. 다시 골라 주세요');
    await waitFor(() => expect(screen.queryByRole('checkbox', { name: /김서연 명단에 넣기/ })).not.toBeInTheDocument());
  });

  it.each(['NOT_TEAM_MEMBER', 'DUPLICATE_MEMBER'])(
    '%s면 "팀원 목록이 바뀌었어요. 다시 골라 주세요"를 보여 준다',
    async (code) => {
      await openAdd({ addMembersResponse: () => HttpResponse.json({ code }, { status: 400 }) });
      fireEvent.click(picked('이도윤'));
      submit();
      expect(await screen.findByRole('alert')).toHaveTextContent('팀원 목록이 바뀌었어요. 다시 골라 주세요');
    },
  );

  it('권한이 없다는 응답(403)이면 토스트를 띄운다', async () => {
    await openAdd({ addMembersResponse: () => HttpResponse.json({ code: 'NOT_TEAM_LEADER' }, { status: 403 }) });
    fireEvent.click(picked('이도윤'));
    submit();
    expect(await screen.findByText('이 일을 할 권한이 없어요')).toBeInTheDocument();
  });

  it('다른 오류면 공통 문구를 보여 주고 고른 것은 그대로 둔다', async () => {
    await openAdd({ addMembersResponse: () => HttpResponse.json({ code: 'SERVER_BUSY' }, { status: 503 }) });
    fireEvent.click(picked('이도윤'));
    submit();
    expect(await screen.findByRole('alert')).toHaveTextContent('지금 사용하는 사람이 많아요');
    expect(picked('이도윤')).toBeChecked();
  });

  it('고른 것이 있는데 뒤로 가면 버릴지 묻고, "버리기"면 명단 탭으로 간다', async () => {
    const { router } = await openAdd();
    fireEvent.click(picked('이도윤'));
    fireEvent.click(screen.getByRole('button', { name: '뒤로' }));
    await screen.findByRole('alertdialog', { name: '쓰던 내용을 버릴까요?' });
    expect(router.state.location.pathname).toBe('/teams/7/performances/3/members/add');
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: '버리기' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/teams/7/performances/3/members'));
  });
});
