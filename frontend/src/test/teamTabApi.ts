import { http, HttpResponse } from 'msw';
import { server } from './server';

// 팀 탭 테스트에서 쓰는 API 흉내(02_TeamSpace_spec.md API 명세). 내 계정은 42번(src/test/tokens.ts)이다

export interface FakeMember {
  accountId: number;
  name: string;
  generation: number | null;
  role: 'LEADER' | 'MEMBER';
}

export interface FakeJoinRequest {
  requestId: number;
  accountId: number;
  name: string;
  generation: number | null;
  requestedAt: string;
}

export const LEADER: FakeMember = { accountId: 42, name: '박준하', generation: 24, role: 'LEADER' };
export const MEMBER_KIM: FakeMember = { accountId: 50, name: '김서연', generation: 23, role: 'MEMBER' };
export const REQUEST_JISU: FakeJoinRequest = {
  requestId: 31,
  accountId: 51,
  name: '김지수',
  generation: 25,
  requestedAt: '2026-12-01T03:00:00Z',
};

interface TeamTabOptions {
  /** 내 역할. 팀원이면 팀장 API(입장 요청, 초대 링크)는 403이다 */
  myRole?: 'LEADER' | 'MEMBER';
  members?: FakeMember[];
  requests?: FakeJoinRequest[];
  description?: string | null;
  inviteCode?: string;
  /** 연습실 수. null이면 목록 조회가 실패한다 */
  rooms?: number | null;
  /** 내 정보(`/api/me`)와 내 팀 목록(`/api/teams`)은 다른 서버 흉내가 맡을 때 true */
  omitAccount?: boolean;
  /** 팀 정보 조회를 이 응답으로 바꾼다 */
  teamResponse?: () => Response;
  approve?: (request: FakeJoinRequest) => Response;
  reject?: () => Response;
}

/** 팀 7의 팀 탭 서버. calls에는 부른 API를 "메서드 경로"로 모으고, 팀원이 아닌데 팀장 API를 부르면 403을 준다 */
export function teamTabServer(options: TeamTabOptions = {}) {
  const myRole = options.myRole ?? 'LEADER';
  const state = {
    members: options.members ?? [myRole === 'LEADER' ? LEADER : { ...LEADER, role: 'MEMBER' as const }, MEMBER_KIM],
    requests: options.requests ?? [],
    inviteCode: options.inviteCode ?? 'q1w2e3r4',
    calls: [] as string[],
    bodies: [] as unknown[],
  };
  const notLeader = () => HttpResponse.json({ code: 'NOT_TEAM_LEADER' }, { status: 403 });
  const leaderOnly = (call: string, respond: () => Response) => () => {
    state.calls.push(call);
    return myRole === 'LEADER' ? respond() : notLeader();
  };

  if (!options.omitAccount) {
    server.use(
      http.get('/api/me', () => HttpResponse.json({ id: 42, name: '박준하' })),
      http.get('/api/teams', () => HttpResponse.json([{ id: 7, name: '블랙홀', myRole }])),
    );
  }
  server.use(
    http.get('/api/teams/7', () =>
      options.teamResponse
        ? options.teamResponse()
        : HttpResponse.json({
            id: 7,
            name: '블랙홀',
            description: options.description === undefined ? '매주 화목 연습해요' : options.description,
            leaderName: '박준하',
            myRole,
          }),
    ),
    http.get('/api/teams/7/members', () => HttpResponse.json(state.members)),
    http.patch('/api/teams/7/members/me', async ({ request }) => {
      const body = (await request.json()) as { generation: number | null };
      state.calls.push('PATCH /api/teams/7/members/me');
      state.bodies.push(body);
      const me = state.members.find((member) => member.accountId === 42)!;
      me.generation = body.generation;
      return HttpResponse.json(me);
    }),
    http.get(
      '/api/teams/7/join-requests',
      leaderOnly('GET /api/teams/7/join-requests', () => HttpResponse.json(state.requests)),
    ),
    http.post('/api/teams/7/join-requests/:id/approve', ({ params }) => {
      state.calls.push(`POST approve ${params.id}`);
      const request = state.requests.find((item) => String(item.requestId) === params.id)!;
      if (options.approve) return options.approve(request);
      state.requests = state.requests.filter((item) => item !== request);
      const member: FakeMember = {
        accountId: request.accountId,
        name: request.name,
        generation: request.generation,
        role: 'MEMBER',
      };
      state.members.push(member);
      return HttpResponse.json(member);
    }),
    http.post('/api/teams/7/join-requests/:id/reject', ({ params }) => {
      state.calls.push(`POST reject ${params.id}`);
      if (options.reject) return options.reject();
      state.requests = state.requests.filter((item) => String(item.requestId) !== params.id);
      return new HttpResponse(null, { status: 204 });
    }),
    http.get(
      '/api/teams/7/invite-code',
      leaderOnly('GET /api/teams/7/invite-code', () => HttpResponse.json({ inviteCode: state.inviteCode })),
    ),
    http.post(
      '/api/teams/7/invite-code',
      leaderOnly('POST /api/teams/7/invite-code', () => {
        state.inviteCode = 'n3wc0de9';
        return HttpResponse.json({ inviteCode: state.inviteCode });
      }),
    ),
    http.get('/api/teams/7/practice-rooms', () =>
      options.rooms === null
        ? HttpResponse.json({ code: 'INTERNAL' }, { status: 500 })
        : HttpResponse.json(
            Array.from({ length: options.rooms ?? 4 }, (_, index) => ({
              id: index + 1,
              name: `연습실 ${index + 1}`,
              address: null,
              rentalFee: null,
            })),
          ),
    ),
  );
  return state;
}
