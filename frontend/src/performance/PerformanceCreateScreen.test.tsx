import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { openApp, refreshOk } from '../test/openApp';
import { performanceServer } from '../test/performanceApi';
import { server } from '../test/server';

// 06_Performance_spec.md 화면 섹션의 "공연 만들기", "상태별 화면". API: POST /api/teams/{teamId}/performances

async function openCreate(options: Parameters<typeof performanceServer>[0] = {}) {
  server.use(refreshOk);
  const api = performanceServer(options);
  const app = openApp('/teams/7/performances/new');
  await screen.findByRole('textbox', { name: '공연 이름' });
  await screen.findByRole('checkbox', { name: '24기 박준하 명단에 넣기' });
  return { ...app, api };
}

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByRole('textbox', { name: label }), { target: { value } });
const submit = () => fireEvent.click(screen.getByRole('button', { name: '공연 만들기' }));
const listed = (label: string) => screen.getByRole('checkbox', { name: `${label} 명단에 넣기` });
const director = (label: string) => screen.getByRole('checkbox', { name: `${label} 디렉터` });

describe('공연 만들기: 화면', () => {
  it('상단 바의 뒤로와 제목, 이름과 설명 칸, "공연 만들기" 버튼이 있다', async () => {
    await openCreate();
    expect(screen.getByTestId('screen-performance-new')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '뒤로' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: '공연 만들기' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: '공연 이름' })).toHaveAttribute('maxlength', '100');
    // 설명은 이모지를 허용하므로 브라우저 기본 제한을 쓰지 않는다(PR 31 리뷰)
    expect(screen.getByRole('textbox', { name: '공연 설명 (선택)' })).not.toHaveAttribute('maxlength');
    expect(screen.getByRole('button', { name: '공연 만들기' })).toHaveAttribute('data-variant', 'primary');
  });

  it('명단 고르기: 라벨, 안내, 팀원 행(아바타, "기수 이름", 두 체크박스)을 보여 준다', async () => {
    await openCreate();
    const group = screen.getByRole('group', { name: '명단' });
    expect(within(group).getByText('디렉터는 곡을 만들고 연습 영상을 올려요')).toBeInTheDocument();
    expect(within(group).getAllByTestId('avatar')).toHaveLength(3);
    expect(within(group).getByText('24기 박준하')).toBeInTheDocument();
    expect(within(group).getByText('23기 김서연')).toBeInTheDocument();
    expect(within(group).getByText('이도윤')).toBeInTheDocument(); // 기수가 없으면 이름만
    expect(within(group).getAllByRole('checkbox')).toHaveLength(6);
  });

  it('팀장 행은 명단 체크가 고정(해제할 수 없음)이고, 디렉터는 미리 체크되어 있다', async () => {
    await openCreate();
    expect(listed('24기 박준하')).toBeChecked();
    expect(listed('24기 박준하')).toBeDisabled();
    expect(director('24기 박준하')).toBeChecked();
    expect(director('24기 박준하')).toBeEnabled();
  });

  it('다른 팀원은 처음에 명단에 없고, 명단에 넣지 않은 사람의 디렉터 체크박스는 비활성이다', async () => {
    await openCreate();
    expect(listed('23기 김서연')).not.toBeChecked();
    expect(director('23기 김서연')).toBeDisabled();
    fireEvent.click(listed('23기 김서연'));
    expect(listed('23기 김서연')).toBeChecked();
    expect(director('23기 김서연')).toBeEnabled();
  });

  it('명단에서 빼면 디렉터 체크도 풀린다', async () => {
    await openCreate();
    fireEvent.click(listed('23기 김서연'));
    fireEvent.click(director('23기 김서연'));
    expect(director('23기 김서연')).toBeChecked();
    fireEvent.click(listed('23기 김서연'));
    expect(director('23기 김서연')).not.toBeChecked();
    expect(director('23기 김서연')).toBeDisabled();
  });

  it('팀장이 아니면 화면을 열 수 없다고 알리고 공연 목록으로 가는 버튼을 둔다', async () => {
    server.use(refreshOk);
    performanceServer({ myRole: 'MEMBER' });
    openApp('/teams/7/performances/new');
    expect(await screen.findByRole('heading', { name: '공연은 팀장만 만들 수 있어요' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '공연 목록으로' })).toHaveAttribute('href', '/teams/7/performances');
    expect(screen.queryByRole('textbox', { name: '공연 이름' })).not.toBeInTheDocument();
  });
});

describe('공연 만들기: 보내기', () => {
  it('앞뒤 공백을 지우고, 팀장만 있는 명단과 설명 없음(null)으로 보낸 뒤 공연 상세(영상 탭)로 가며 토스트를 띄운다', async () => {
    const { router, api } = await openCreate();
    type('공연 이름', '  2026 정기공연 ');
    submit();
    expect(await screen.findByTestId('screen-performance-videos')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/teams/7/performances/3/videos');
    expect(api.bodies).toEqual([
      { name: '2026 정기공연', description: null, members: [{ accountId: 42, role: 'DIRECTOR' }] },
    ]);
    expect(screen.getByText('공연을 만들었어요')).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('고른 명단과 역할(디렉터, 팀원)을 보낸다. 팀장의 디렉터 체크를 풀면 팀원으로 보낸다', async () => {
    const { api } = await openCreate();
    type('공연 이름', '쇼케이스');
    type('공연 설명 (선택)', '12월 20일 🔥');
    fireEvent.click(listed('23기 김서연'));
    fireEvent.click(director('23기 김서연'));
    fireEvent.click(listed('이도윤'));
    fireEvent.click(director('24기 박준하'));
    submit();
    await waitFor(() => expect(api.bodies).toHaveLength(1));
    expect(api.bodies[0]).toEqual({
      name: '쇼케이스',
      description: '12월 20일 🔥',
      members: [
        { accountId: 42, role: 'MEMBER' },
        { accountId: 50, role: 'DIRECTOR' },
        { accountId: 51, role: 'MEMBER' },
      ],
    });
  });

  it('자모로 풀어 쓴 한글(NFD)은 합친 글자 수로 세어 보여 주고, 합친 값을 보낸다(PR 33 리뷰)', async () => {
    const { api } = await openCreate();
    // 이름: 풀어 쓰면 11자, 합치면 4자. 설명: 풀어 쓰면 120자(제한 초과처럼 보이지만), 합치면 60자
    type('공연 이름', '정기공연'.normalize('NFD'));
    type('공연 설명 (선택)', '가'.repeat(60).normalize('NFD'));
    expect(screen.getByText('4/100')).toBeInTheDocument();
    expect(screen.getByText('60/100')).toBeInTheDocument();
    expect(screen.getByText('60/100')).not.toHaveAttribute('data-limit');
    submit();
    await waitFor(() => expect(api.bodies).toHaveLength(1));
    expect(api.bodies[0]).toMatchObject({ name: '정기공연', description: '가'.repeat(60) });
    expect(screen.queryByText('100자까지 쓸 수 있어요')).not.toBeInTheDocument();
  });

  it('규칙에 맞지 않으면 보내지 않고 칸 아래에 알린다', async () => {
    const { api } = await openCreate();
    type('공연 이름', '공연!');
    type('공연 설명 (선택)', '가'.repeat(101));
    submit();
    expect(await screen.findByText('한글, 영문, 숫자로 100자까지 써 주세요')).toBeInTheDocument();
    expect(screen.getByText('100자까지 쓸 수 있어요')).toBeInTheDocument();
    expect(api.bodies).toEqual([]);
  });

  it.each([
    ['INVALID_PERFORMANCE_NAME', '공연 이름', '한글, 영문, 숫자로 100자까지 써 주세요'],
    ['INVALID_PERFORMANCE_DESCRIPTION', '공연 설명 (선택)', '100자까지 쓸 수 있어요'],
  ])('서버가 %s로 거절하면 그 칸 아래에 알린다', async (code, label, message) => {
    const { router } = await openCreate({
      createResponse: () => HttpResponse.json({ code }, { status: 400 }),
    });
    type('공연 이름', '정기공연');
    submit();
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.getByRole('textbox', { name: label })).toHaveAttribute('aria-invalid', 'true');
    expect(router.state.location.pathname).toBe('/teams/7/performances/new');
  });

  it.each(['NOT_TEAM_MEMBER', 'DUPLICATE_MEMBER', 'LEADER_NOT_IN_MEMBERS'])(
    '명단 오류 %s면 "팀원 목록이 바뀌었어요. 다시 골라 주세요"를 버튼 위에 보여 주고 팀원 목록을 다시 불러온다',
    async (code) => {
      let memberCalls = 0;
      await openCreate({ createResponse: () => HttpResponse.json({ code }, { status: 400 }) });
      server.use(
        http.get('/api/teams/7/members', () => {
          memberCalls += 1;
          return HttpResponse.json([{ accountId: 42, name: '박준하', generation: 24, role: 'LEADER' }]);
        }),
      );
      type('공연 이름', '정기공연');
      submit();
      expect(await screen.findByRole('alert')).toHaveTextContent('팀원 목록이 바뀌었어요. 다시 골라 주세요');
      await waitFor(() => expect(memberCalls).toBeGreaterThan(0));
      await waitFor(() => expect(screen.queryByText('23기 김서연')).not.toBeInTheDocument());
    },
  );

  it('다른 오류면 공통 문구를 보여 주고 입력한 내용은 그대로 둔다', async () => {
    const { router } = await openCreate({
      createResponse: () => HttpResponse.json({ code: 'SERVER_BUSY' }, { status: 503 }),
    });
    type('공연 이름', '정기공연');
    submit();
    expect(await screen.findByRole('alert')).toHaveTextContent('지금 사용하는 사람이 많아요');
    expect(screen.getByRole('textbox', { name: '공연 이름' })).toHaveValue('정기공연');
    expect(router.state.location.pathname).toBe('/teams/7/performances/new');
  });

  it('입력한 내용이 있는데 뒤로 가면 버릴지 묻고, "버리기"면 공연 목록으로 간다', async () => {
    const { router } = await openCreate();
    type('공연 이름', '정기공연');
    fireEvent.click(screen.getByRole('button', { name: '뒤로' }));
    await screen.findByRole('alertdialog', { name: '쓰던 내용을 버릴까요?' });
    expect(router.state.location.pathname).toBe('/teams/7/performances/new');
    fireEvent.click(screen.getByRole('button', { name: '버리기' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/teams/7/performances'));
  });
});
