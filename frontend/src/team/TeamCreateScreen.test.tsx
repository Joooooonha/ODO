import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { openApp, refreshOk } from '../test/openApp';
import { server } from '../test/server';
import { teamServer } from '../test/teamApi';

// 02_TeamSpace_spec.md 화면 섹션의 "팀 만들기", "상태별 화면". API: POST /api/teams

/** 팀을 만들면 내 팀 목록에 들어가는 서버. respond를 주면 그 응답을 대신 준다 */
async function openCreate(respond?: () => Response) {
  server.use(refreshOk);
  const api = teamServer();
  const bodies: unknown[] = [];
  server.use(
    http.post('/api/teams', async ({ request }) => {
      const body = (await request.json()) as { name: string };
      bodies.push(body);
      if (respond) return respond();
      api.teams.push({ id: 12, name: body.name, myRole: 'LEADER' });
      return HttpResponse.json(
        { id: 12, name: body.name, description: null, leaderName: '박준하', myRole: 'LEADER' },
        { status: 201 },
      );
    }),
  );
  const app = openApp('/teams/new');
  await screen.findByRole('textbox', { name: '팀 이름' });
  return { ...app, bodies };
}

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByRole('textbox', { name: label }), { target: { value } });
const submit = () => fireEvent.click(screen.getByRole('button', { name: '팀 만들기' }));

describe('팀 만들기', () => {
  it('상단 바의 뒤로와 제목, 세 입력칸과 안내, "팀 만들기"를 보여 준다', async () => {
    await openCreate();
    expect(screen.getByRole('button', { name: '뒤로' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: '팀 만들기' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: '팀 이름' })).toHaveAccessibleDescription('한글, 영문, 숫자, 띄어쓰기');
    expect(screen.getByRole('textbox', { name: '팀 이름' })).toHaveAttribute('maxlength', '30');
    expect(screen.getByRole('textbox', { name: '팀 소개 (선택)' })).toHaveAccessibleDescription(
      '초대 링크를 연 사람에게 보여요',
    );
    // 이모지를 100자까지 쓸 수 있게 브라우저 기본 제한(UTF-16 단위)을 쓰지 않는다(PR 31 리뷰)
    expect(screen.getByRole('textbox', { name: '팀 소개 (선택)' })).not.toHaveAttribute('maxlength');
    const generation = screen.getByRole('textbox', { name: '내 기수 (선택)' });
    expect(generation).toHaveAttribute('inputmode', 'numeric');
    expect(generation).toHaveAccessibleDescription('기');
    expect(screen.getByRole('button', { name: '팀 만들기' })).toHaveAttribute('data-variant', 'primary');
  });

  it('앞뒤 공백을 지워 보내고, 만든 팀의 팀 탭으로 가며 토스트를 띄운다(확인을 묻지 않는다)', async () => {
    const { router, bodies } = await openCreate();
    type('팀 이름', '  블랙홀 ');
    type('팀 소개 (선택)', ' 매주 화목 연습해요 \n');
    type('내 기수 (선택)', '24');
    submit();
    expect(await screen.findByTestId('screen-team')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/teams/12');
    expect(bodies).toEqual([{ name: '블랙홀', description: '매주 화목 연습해요', generation: 24 }]);
    expect(screen.getByText('팀을 만들었어요')).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('만든 뒤 내비게이션의 팀 이름과 주소가 새 팀을 가리킨다', async () => {
    await openCreate();
    type('팀 이름', '블랙홀');
    submit();
    await screen.findByTestId('screen-team');
    const slot = await screen.findByTestId('team-switch-slot');
    expect(await within(slot).findByRole('button', { name: '팀 스페이스 블랙홀, 팀 바꾸기' })).toBeInTheDocument();
  });

  it('선택 칸을 비우면 null로 보낸다', async () => {
    const { bodies } = await openCreate();
    type('팀 이름', '블랙홀');
    submit();
    await waitFor(() => expect(bodies).toEqual([{ name: '블랙홀', description: null, generation: null }]));
  });

  it('규칙에 맞지 않으면 보내지 않고 칸 아래에 알리며, 첫 오류 칸으로 포커스를 옮긴다', async () => {
    const { bodies } = await openCreate();
    type('팀 이름', '블랙홀!');
    type('내 기수 (선택)', '1000');
    submit();
    expect(await screen.findByText('한글, 영문, 숫자, 띄어쓰기로 30자까지 써 주세요')).toBeInTheDocument();
    expect(screen.getByText('1부터 999까지 숫자로 써 주세요')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('textbox', { name: '팀 이름' })).toHaveFocus());
    expect(bodies).toEqual([]);
  });

  it.each([
    ['INVALID_TEAM_NAME', '팀 이름', '한글, 영문, 숫자, 띄어쓰기로 30자까지 써 주세요'],
    ['INVALID_TEAM_DESCRIPTION', '팀 소개 (선택)', '100자까지 쓸 수 있어요'],
    ['INVALID_GENERATION', '내 기수 (선택)', '1부터 999까지 숫자로 써 주세요'],
  ])('서버가 %s로 거절하면 그 칸 아래에 알린다', async (code, label, message) => {
    const { router } = await openCreate(() => HttpResponse.json({ code }, { status: 400 }));
    type('팀 이름', '블랙홀');
    submit();
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.getByRole('textbox', { name: label })).toHaveAttribute('aria-invalid', 'true');
    expect(router.state.location.pathname).toBe('/teams/new');
  });

  it('다른 오류면 공통 문구를 보여 주고 입력한 내용은 그대로 둔다', async () => {
    const { router } = await openCreate(() => HttpResponse.json({ code: 'SERVER_BUSY' }, { status: 503 }));
    type('팀 이름', '블랙홀');
    submit();
    expect(await screen.findByRole('alert')).toHaveTextContent('지금 사용하는 사람이 많아요');
    expect(screen.getByRole('textbox', { name: '팀 이름' })).toHaveValue('블랙홀');
    expect(router.state.location.pathname).toBe('/teams/new');
  });

  it('팀 소개에 이모지를 100자(코드 포인트)까지 쓸 수 있고, 그대로 보낸다(PR 31 리뷰)', async () => {
    const { bodies } = await openCreate();
    const emojis = '💃'.repeat(60);
    type('팀 이름', '블랙홀');
    type('팀 소개 (선택)', emojis);
    expect(screen.getByText('60/100')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: '팀 소개 (선택)' })).toHaveValue(emojis);
    submit();
    await waitFor(() => expect(bodies).toEqual([{ name: '블랙홀', description: emojis, generation: null }]));
  });

  it('팀 소개가 100자를 넘으면 글자 수가 제한 색이 되고, 저장할 때 알리며 보내지 않는다(PR 31 리뷰)', async () => {
    const { bodies } = await openCreate();
    type('팀 이름', '블랙홀');
    type('팀 소개 (선택)', '가'.repeat(101));
    expect(screen.getByText('101/100')).toHaveAttribute('data-limit', 'true');
    submit();
    expect(await screen.findByRole('alert')).toHaveTextContent('100자까지 쓸 수 있어요');
    expect(bodies).toEqual([]);
  });

  it('입력한 내용이 있는데 뒤로 가면 버릴지 묻고, "버리기"면 /teams로 간다', async () => {
    const { router } = await openCreate();
    type('팀 이름', '블랙홀');
    fireEvent.click(screen.getByRole('button', { name: '뒤로' }));
    const dialog = await screen.findByRole('alertdialog', { name: '쓰던 내용을 버릴까요?' });
    expect(router.state.location.pathname).toBe('/teams/new');
    fireEvent.click(screen.getByRole('button', { name: '버리기' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/teams'));
    expect(dialog).not.toBeInTheDocument();
  });
});
