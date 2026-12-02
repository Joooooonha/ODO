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

export interface FakeSong {
  id: number;
  performanceId: number;
  name: string;
  directorAccountId: number;
  directorName: string;
  mine: boolean;
}

export const HYPE_BOY: FakeSong = {
  id: 12,
  performanceId: 3,
  name: 'Hype Boy (Remix)',
  directorAccountId: 42,
  directorName: '박준하',
  mine: true,
};
export const SUPERNOVA: FakeSong = {
  id: 13,
  performanceId: 3,
  name: 'Supernova',
  directorAccountId: 50,
  directorName: '김서연',
  mine: false,
};

/** 공연 명단(3번 공연)의 한 항목 */
export interface FakeRosterMember {
  accountId: number;
  name: string;
  generation: number | null;
  role: 'DIRECTOR' | 'MEMBER';
}

export const ROSTER: FakeRosterMember[] = [
  { accountId: 42, name: '박준하', generation: 24, role: 'DIRECTOR' },
  { accountId: 50, name: '김서연', generation: 23, role: 'DIRECTOR' },
  { accountId: 60, name: '정하늘', generation: 25, role: 'MEMBER' },
];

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
  /** 3번 공연에서 내 역할(공연 상세의 myRole) */
  performanceRole?: 'DIRECTOR' | 'MEMBER';
  songs?: FakeSong[];
  roster?: FakeRosterMember[];
  /** 곡 만들기, 곡 수정, 곡 삭제, 명단 추가, 디렉터 지정을 이 응답으로 바꾼다 */
  createSongResponse?: () => Response;
  updateSongResponse?: () => Response;
  deleteSongResponse?: () => Response;
  addMembersResponse?: () => Response;
  designateResponse?: () => Response;
}

/** 팀 7의 공연 서버. calls에는 부른 API를 "메서드 경로"로, bodies에는 보낸 본문을 모은다 */
export function performanceServer(options: Options = {}) {
  const myRole = options.myRole ?? 'LEADER';
  const state = {
    performances: options.performances ?? [REGULAR, SHOWCASE],
    calls: [] as string[],
    bodies: [] as unknown[],
    detail: { ...REGULAR, myRole: options.performanceRole ?? REGULAR.myRole, teamId: 7 },
    // 테스트마다 새 복사본을 쓴다(곡 이름 수정이 다른 테스트의 기준 값을 바꾸지 않게)
    songs: (options.songs ?? [HYPE_BOY, SUPERNOVA]).map((song) => ({ ...song })),
    roster: options.roster ?? ROSTER.map((member) => ({ ...member })),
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
    http.get('/api/performances/3/songs', () => HttpResponse.json(state.songs)),
    http.post('/api/performances/3/songs', async ({ request }) => {
      state.calls.push('POST /api/performances/3/songs');
      const body = (await request.json()) as { name: string };
      state.bodies.push(body);
      if (options.createSongResponse) return options.createSongResponse();
      const song: FakeSong = {
        id: 20,
        performanceId: 3,
        name: body.name,
        directorAccountId: 42,
        directorName: '박준하',
        mine: true,
      };
      state.songs = [...state.songs, song];
      return HttpResponse.json(song, { status: 201 });
    }),
    http.put('/api/songs/:id', async ({ request, params }) => {
      state.calls.push(`PUT /api/songs/${params.id}`);
      const body = (await request.json()) as { name: string };
      state.bodies.push(body);
      if (options.updateSongResponse) return options.updateSongResponse();
      const song = state.songs.find((item) => String(item.id) === params.id)!;
      song.name = body.name;
      return HttpResponse.json(song);
    }),
    http.delete('/api/songs/:id', ({ params }) => {
      state.calls.push(`DELETE /api/songs/${params.id}`);
      if (options.deleteSongResponse) return options.deleteSongResponse();
      state.songs = state.songs.filter((item) => String(item.id) !== params.id);
      return new HttpResponse(null, { status: 204 });
    }),
    http.get('/api/performances/3/members', () => HttpResponse.json(state.roster)),
    http.post('/api/performances/3/members', async ({ request }) => {
      state.calls.push('POST /api/performances/3/members');
      const body = (await request.json()) as { members: { accountId: number; role: 'DIRECTOR' | 'MEMBER' }[] };
      state.bodies.push(body);
      if (options.addMembersResponse) return options.addMembersResponse();
      const added = body.members.map((entry) => {
        const person = (options.members ?? TEAM_MEMBERS).find((member) => member.accountId === entry.accountId)!;
        return { accountId: entry.accountId, name: person.name, generation: person.generation, role: entry.role };
      });
      state.roster = [...state.roster, ...added];
      return HttpResponse.json(added, { status: 201 });
    }),
    http.patch('/api/performances/3/members/:accountId', async ({ request, params }) => {
      state.calls.push(`PATCH /api/performances/3/members/${params.accountId}`);
      state.bodies.push(await request.json());
      if (options.designateResponse) return options.designateResponse();
      const member = state.roster.find((item) => String(item.accountId) === params.accountId)!;
      member.role = 'DIRECTOR';
      return HttpResponse.json(member);
    }),
  );
  return state;
}
