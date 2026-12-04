import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { openApp, refreshOk } from '../test/openApp';
import { server } from '../test/server';
import { PENDING_REQUEST, teamServer } from '../test/teamApi';

// 02_TeamSpace_spec.md 화면 섹션의 "초대 확인", "상태별 화면". API: GET /api/invites/{code}, 입장 요청 보내기, 취소

type MyStatus = 'NONE' | 'PENDING' | 'MEMBER';

const BASE = { teamId: 9, teamName: '브레이킹 크루', leaderName: '김서연', description: '매주 화목 연습해요' };

/** 초대 확인과 입장 요청의 가짜 서버. 요청을 보내면 PENDING, 취소하면 NONE이 된다 */
async function openInvite({
  status = 'NONE' as MyStatus,
  description = BASE.description as string | null,
  post,
}: { status?: MyStatus; description?: string | null; post?: (state: { status: MyStatus }) => Response } = {}) {
  server.use(refreshOk);
  const api = teamServer({ teams: [{ id: 7, name: '블랙홀', myRole: 'LEADER' }] });
  const state = { status, bodies: [] as unknown[] };
  server.use(
    http.get('/api/invites/:code', () =>
      HttpResponse.json({
        ...BASE,
        description,
        myStatus: state.status,
        myRequestId: state.status === 'PENDING' ? 31 : null,
      }),
    ),
    http.post('/api/invites/:code/join-requests', async ({ request, params }) => {
      state.bodies.push({ code: params.code, body: await request.json() });
      if (post) return post(state);
      state.status = 'PENDING';
      return HttpResponse.json(PENDING_REQUEST, { status: 201 });
    }),
    http.delete('/api/join-requests/:requestId', ({ params }) => {
      api.calls.push(`DELETE /api/join-requests/${params.requestId}`);
      state.status = 'NONE';
      return new HttpResponse(null, { status: 204 });
    }),
  );
  const app = openApp('/invite/abc123');
  await screen.findByRole('heading', { level: 1, name: '브레이킹 크루 팀 스페이스에 들어갈까요?' });
  return { ...app, api, state };
}

describe('초대 확인: 공통', () => {
  it('뒤로 버튼, 팀 이름이 든 제목, 팀장 이름과 소개를 보여 준다. 내비게이션은 없다', async () => {
    await openInvite();
    expect(screen.getByRole('button', { name: '뒤로' })).toBeInTheDocument();
    const info = screen.getByRole('region', { name: '팀 정보' });
    expect(within(info).getByText('김서연')).toBeInTheDocument();
    expect(within(info).getByText('매주 화목 연습해요')).toBeInTheDocument();
    expect(info).toHaveAttribute('data-tone', 'gray');
    expect(screen.queryByTestId('bottom-nav')).not.toBeInTheDocument();
  });

  it('소개가 없으면 "소개가 없어요"', async () => {
    await openInvite({ description: null });
    expect(screen.getByText('소개가 없어요')).toBeInTheDocument();
  });

  it('링크로 바로 들어와 뒤로를 누르면 홈으로 간다', async () => {
    const { router } = await openInvite();
    fireEvent.click(screen.getByRole('button', { name: '뒤로' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
  });
});

describe('요청할 수 있음(NONE)', () => {
  const send = () => fireEvent.click(screen.getByRole('button', { name: '입장 요청 보내기' }));
  const typeGeneration = (value: string) =>
    fireEvent.change(screen.getByRole('textbox', { name: '내 기수 (선택)' }), { target: { value } });

  it('기수 칸, 안내, "입장 요청 보내기"를 보여 준다', async () => {
    await openInvite();
    expect(screen.getByRole('textbox', { name: '내 기수 (선택)' })).toHaveAttribute('inputmode', 'numeric');
    expect(screen.getByText('팀장이 승인하면 팀원이 돼요')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '입장 요청 보내기' })).toHaveAttribute('data-variant', 'primary');
  });

  it('보내면 같은 화면이 대기 중으로 바뀌고 토스트를 띄운다', async () => {
    const { router, state } = await openInvite();
    typeGeneration('25');
    send();
    expect(await screen.findByText('대기 중')).toBeInTheDocument();
    expect(screen.getByText('입장 요청을 보냈어요')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/invite/abc123');
    expect(state.bodies).toEqual([{ code: 'abc123', body: { generation: 25 } }]);
    expect(screen.queryByRole('textbox', { name: '내 기수 (선택)' })).not.toBeInTheDocument();
  });

  it('기수를 비우면 null로 보낸다', async () => {
    const { state } = await openInvite();
    send();
    await waitFor(() => expect(state.bodies).toEqual([{ code: 'abc123', body: { generation: null } }]));
  });

  it('기수가 규칙에 맞지 않으면 보내지 않고 칸 아래에 알린다', async () => {
    const { state } = await openInvite();
    typeGeneration('0');
    send();
    expect(await screen.findByRole('alert')).toHaveTextContent('1부터 999까지 숫자로 써 주세요');
    expect(state.bodies).toEqual([]);
  });

  it('서버가 INVALID_GENERATION으로 거절하면 칸 아래에 알린다', async () => {
    await openInvite({ post: () => HttpResponse.json({ code: 'INVALID_GENERATION' }, { status: 400 }) });
    send();
    expect(await screen.findByRole('alert')).toHaveTextContent('1부터 999까지 숫자로 써 주세요');
  });

  it.each([
    ['ALREADY_REQUESTED', 'PENDING' as const, '대기 중'],
    ['ALREADY_MEMBER', 'MEMBER' as const, '이미 이 팀의 팀원이에요'],
  ])('%s면 초대 확인을 다시 불러와 지금 상태로 바꾼다', async (code, status, text) => {
    await openInvite({
      post: (state) => {
        state.status = status;
        return HttpResponse.json({ code }, { status: 409 });
      },
    });
    send();
    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it('다른 오류면 공통 문구를 보여 주고 입력한 기수는 그대로 둔다', async () => {
    await openInvite({ post: () => HttpResponse.json({ code: 'SERVER_BUSY' }, { status: 503 }) });
    typeGeneration('25');
    send();
    expect(await screen.findByRole('alert')).toHaveTextContent('지금 사용하는 사람이 많아요');
    expect(screen.getByRole('textbox', { name: '내 기수 (선택)' })).toHaveValue('25');
  });
});

describe('대기 중(PENDING)', () => {
  it('"대기 중" 칩, 안내, "요청 취소"와 "홈으로"를 보여 준다', async () => {
    await openInvite({ status: 'PENDING' });
    expect(screen.getByText('대기 중')).toHaveAttribute('data-tone', 'neutral');
    expect(screen.getByText('팀장이 승인하면 알림으로 알려 드려요')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '요청 취소' })).toHaveAttribute('data-variant', 'secondary');
    expect(screen.getByRole('link', { name: '홈으로' })).toHaveAttribute('href', '/');
  });

  it('"요청 취소"를 누르면 확인 없이 취소하고 요청할 수 있는 상태로 돌아간다', async () => {
    const { api } = await openInvite({ status: 'PENDING' });
    fireEvent.click(screen.getByRole('button', { name: '요청 취소' }));
    expect(await screen.findByRole('button', { name: '입장 요청 보내기' })).toBeInTheDocument();
    expect(screen.getByText('입장 요청을 취소했어요')).toBeInTheDocument();
    expect(api.calls).toEqual(['DELETE /api/join-requests/31']);
  });
});

describe('이미 팀원(MEMBER)', () => {
  it('안내와 그 팀의 팀 탭으로 가는 "팀으로 가기"를 보여 준다', async () => {
    const { router, api } = await openInvite({ status: 'MEMBER' });
    api.teams.push({ id: 9, name: '브레이킹 크루', myRole: 'MEMBER' });
    expect(screen.getByText('이미 이 팀의 팀원이에요')).toBeInTheDocument();
    const go = screen.getByRole('link', { name: '팀으로 가기' });
    expect(go).toHaveAttribute('href', '/teams/9');
    expect(go).toHaveAttribute('data-variant', 'primary');
    fireEvent.click(go);
    await waitFor(() => expect(router.state.location.pathname).toBe('/teams/9'));
    const slot = await screen.findByTestId('team-switch-slot');
    expect(
      await within(slot).findByRole('button', { name: '팀 스페이스 브레이킹 크루, 팀 바꾸기' }),
    ).toBeInTheDocument();
  });
});

describe('불러오지 못함', () => {
  it('무효인 링크면 알려 주고 "홈으로"를 둔다', async () => {
    server.use(refreshOk);
    teamServer();
    server.use(http.get('/api/invites/:code', () => HttpResponse.json({ code: 'INVITE_NOT_FOUND' }, { status: 404 })));
    openApp('/invite/old');
    expect(await screen.findByRole('heading', { name: '더 쓸 수 없는 초대 링크예요' })).toBeInTheDocument();
    expect(screen.getByText('팀장에게 새 링크를 받아 보세요')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '홈으로' })).toHaveAttribute('href', '/');
    expect(screen.queryByRole('button', { name: '다시 불러오기' })).not.toBeInTheDocument();
  });

  it('보내는 사이에 링크가 무효가 되면 같은 안내로 바뀐다', async () => {
    let gone = false;
    server.use(refreshOk);
    teamServer();
    server.use(
      http.get('/api/invites/:code', () =>
        gone
          ? HttpResponse.json({ code: 'INVITE_NOT_FOUND' }, { status: 404 })
          : HttpResponse.json({ ...BASE, myStatus: 'NONE', myRequestId: null }),
      ),
      http.post('/api/invites/:code/join-requests', () => {
        gone = true;
        return HttpResponse.json({ code: 'INVITE_NOT_FOUND' }, { status: 404 });
      }),
    );
    openApp('/invite/abc123');
    fireEvent.click(await screen.findByRole('button', { name: '입장 요청 보내기' }));
    expect(await screen.findByText('더 쓸 수 없는 초대 링크예요')).toBeInTheDocument();
  });

  it('다른 오류면 "불러오지 못했어요"와 다시 불러오기를 보여 준다', async () => {
    server.use(refreshOk);
    teamServer();
    server.use(http.get('/api/invites/:code', () => HttpResponse.json({ code: 'INTERNAL' }, { status: 500 })));
    openApp('/invite/abc123');
    expect(await screen.findByRole('button', { name: '다시 불러오기' })).toBeInTheDocument();
  });
});
