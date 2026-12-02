import { http, HttpResponse } from 'msw';
import { server } from './server';

// 공연 화면 테스트에서 쓰는 API 흉내(06_Performance_spec.md API 명세). 내 계정은 42번, 팀은 7번이다

export interface FakePerformance {
  id: number;
  name: string;
  description: string | null;
  myRole: 'DIRECTOR' | 'MEMBER';
}

export interface FakeTeamMember {
  accountId: number;
  name: string;
  generation: number | null;
  role: 'LEADER' | 'MEMBER';
}

export const TEAM_MEMBERS: FakeTeamMember[] = [
  { accountId: 42, name: '박준하', generation: 24, role: 'LEADER' },
  { accountId: 50, name: '김서연', generation: 23, role: 'MEMBER' },
  { accountId: 51, name: '이도윤', generation: null, role: 'MEMBER' },
];

export const REGULAR: FakePerformance = {
  id: 3,
  name: '2026 정기공연',
  description: '12월 20일 학생회관',
  myRole: 'DIRECTOR',
};
export const SHOWCASE: FakePerformance = { id: 4, name: '쇼케이스', description: null, myRole: 'MEMBER' };

interface Options {
  /** 내 팀 역할 */
  myRole?: 'LEADER' | 'MEMBER';
  performances?: FakePerformance[];
  members?: FakeTeamMember[];
  /** 공연 상세(3번)를 이 응답으로 바꾼다 */
  detailResponse?: () => Response;
  /** 공연 만들기를 이 응답으로 바꾼다 */
  createResponse?: () => Response;
  /** 공연 수정을 이 응답으로 바꾼다 */
  updateResponse?: () => Response;
}

/** 팀 7의 공연 서버. calls에는 부른 API를 "메서드 경로"로, bodies에는 보낸 본문을 모은다 */
export function performanceServer(options: Options = {}) {
  const myRole = options.myRole ?? 'LEADER';
  const state = {
    performances: options.performances ?? [REGULAR, SHOWCASE],
    calls: [] as string[],
    bodies: [] as unknown[],
    detail: { ...REGULAR, teamId: 7 },
  };
  server.use(
    http.get('/api/me', () => HttpResponse.json({ id: 42, name: '박준하' })),
    http.get('/api/teams', () => HttpResponse.json([{ id: 7, name: '블랙홀', myRole }])),
    http.get('/api/teams/7', () =>
      HttpResponse.json({ id: 7, name: '블랙홀', description: null, leaderName: '박준하', myRole }),
    ),
    http.get('/api/join-requests/me', () => HttpResponse.json([])),
    http.get('/api/teams/7/members', () => HttpResponse.json(options.members ?? TEAM_MEMBERS)),
    http.get('/api/teams/7/performances', () => HttpResponse.json(state.performances)),
    http.post('/api/teams/7/performances', async ({ request }) => {
      state.calls.push('POST /api/teams/7/performances');
      state.bodies.push(await request.json());
      if (options.createResponse) return options.createResponse();
      const created = {
        id: 3,
        teamId: 7,
        name: (state.bodies.at(-1) as { name: string }).name,
        description: null,
        myRole: 'DIRECTOR' as const,
      };
      state.performances = [{ ...created }, ...state.performances];
      return HttpResponse.json(created, { status: 201 });
    }),
    http.get('/api/performances/3', () =>
      options.detailResponse ? options.detailResponse() : HttpResponse.json(state.detail),
    ),
    http.put('/api/performances/3', async ({ request }) => {
      state.calls.push('PUT /api/performances/3');
      const body = (await request.json()) as { name: string; description: string | null };
      state.bodies.push(body);
      if (options.updateResponse) return options.updateResponse();
      state.detail = { ...state.detail, name: body.name, description: body.description };
      return HttpResponse.json(state.detail);
    }),
  );
  return state;
}
