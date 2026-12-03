import { http, HttpResponse } from 'msw';
import { server } from './server';

// 일정 화면 테스트에서 쓰는 API 흉내(03_Schedule_spec.md API 명세). 내 계정은 42번, 팀은 7번(블랙홀)이다
// 기준 시각은 한국 시간 11월 27일(금) 14:00(2026-11-27T05:00:00Z)이다

export type MyStatus = 'REQUIRED' | 'OPTIONAL' | 'EXCLUDED';

export interface FakeScheduleItem {
  id: number;
  title: string;
  startAt: string;
  endAt: string;
  practiceRoomName: string | null;
  votingEnabled: boolean;
  voteDeadline: string | null;
  capacity: number | null;
  confirmedCount: number;
  myStatus: MyStatus;
  myVote: 'YES' | 'NO' | null;
}

/** 목록의 일정 하나. 기본: 11월 28일(토) 오후 7:00 ~ 9:00, 합정 A룸, 5시간 뒤 마감, 5/8명 참여, 선택 참여자(미투표) */
export function scheduleItem(id = 12, patch: Partial<FakeScheduleItem> = {}): FakeScheduleItem {
  return {
    id,
    title: '정기 연습',
    startAt: '2026-11-28T10:00:00Z',
    endAt: '2026-11-28T12:00:00Z',
    practiceRoomName: '합정 A룸',
    votingEnabled: true,
    voteDeadline: '2026-11-27T10:00:00Z',
    capacity: 8,
    confirmedCount: 5,
    myStatus: 'OPTIONAL',
    myVote: null,
    ...patch,
  };
}

export interface FakePracticeRoom {
  id: number;
  name: string;
  address: string | null;
  password: string | null;
  rentalFee: number | null;
  memo: string | null;
  deleted: boolean;
}

export interface FakeScheduleDetail {
  id: number;
  teamId: number;
  type: 'PRACTICE';
  title: string;
  startAt: string;
  durationMinutes: number;
  endAt: string;
  status: 'UPCOMING' | 'DONE';
  practiceRoom: FakePracticeRoom | null;
  memo: string | null;
  votingEnabled: boolean;
  voteDeadline: string | null;
  votingClosed: boolean;
  capacity: number | null;
  confirmedCount: number;
  requiredCount: number;
  myStatus: MyStatus;
  myVote: 'YES' | 'NO' | null;
  createdAt: string;
  updatedAt: string;
}

export const ROOM: FakePracticeRoom = {
  id: 3,
  name: '합정 A룸',
  address: '서울 마포구 양화로 100',
  password: '1234*',
  rentalFee: 15000,
  memo: '엘리베이터 이용',
  deleted: false,
};

/** 상세의 일정. 기본: 12번, 팀 7, 11월 28일(토) 오후 7:00 ~ 9:00(2시간), 투표 일정(5시간 뒤 마감, 정원 8, 참여 5, 필수 2), 선택 참여자(미투표) */
export function scheduleDetail(patch: Partial<FakeScheduleDetail> = {}): FakeScheduleDetail {
  return {
    id: 12,
    teamId: 7,
    type: 'PRACTICE',
    title: '정기 연습',
    startAt: '2026-11-28T10:00:00Z',
    durationMinutes: 120,
    endAt: '2026-11-28T12:00:00Z',
    status: 'UPCOMING',
    practiceRoom: { ...ROOM },
    memo: '물 챙기기',
    votingEnabled: true,
    voteDeadline: '2026-11-27T10:00:00Z',
    votingClosed: false,
    capacity: 8,
    confirmedCount: 5,
    requiredCount: 2,
    myStatus: 'OPTIONAL',
    myVote: null,
    createdAt: '2026-11-20T05:00:00Z',
    updatedAt: '2026-11-20T05:00:00Z',
    ...patch,
  };
}

export type VoteStatus = 'PENDING' | 'CONFIRMED' | 'FULL' | 'INVALID';

export interface FakeVoteResult {
  status: VoteStatus;
  reason?: 'SCHEDULE_NOT_FOUND' | 'NOT_VOTING_SCHEDULE' | 'VOTING_CLOSED' | 'NOT_OPTIONAL_PARTICIPANT' | null;
}

export interface ListCall {
  status: string;
  page: number;
  size: number;
}

export interface ScheduleServerOptions {
  myRole?: 'LEADER' | 'MEMBER';
  /** 예정 탭과 완료 탭의 일정(전체). 서버가 page와 size로 잘라 준다 */
  upcoming?: FakeScheduleItem[];
  done?: FakeScheduleItem[];
  detail?: FakeScheduleDetail;
  /** 목록 응답을 직접 정한다(오류). 부른 순서대로 호출 정보를 준다 */
  listResponse?: (call: ListCall) => Response | undefined;
  detailResponse?: () => Response;
  deleteResponse?: () => Response;
  /** 투표 접수를 이 응답으로 바꾼다(503 등). undefined를 돌려주면 기본 응답(202)이다 */
  voteResponse?: () => Response | undefined;
  /** 투표 결과를 부를 때마다 하나씩 쓴다. 다 쓰면 마지막 것을 되풀이한다. 기본: 계속 PENDING */
  voteResults?: FakeVoteResult[];
}

/** 팀 7의 일정 서버. calls에는 부른 API를 "메서드 경로"로 모은다 */
export function scheduleServer(options: ScheduleServerOptions = {}) {
  const myRole = options.myRole ?? 'MEMBER';
  const results = [...(options.voteResults ?? [{ status: 'PENDING' as const }])];
  const state = {
    calls: [] as string[],
    listCalls: [] as ListCall[],
    detailCalls: 0,
    voteBodies: [] as { choice: string }[],
    resultCalls: 0,
    /** 상세 응답. 테스트가 고치면 다음 조회부터 바뀐다 */
    detail: options.detail ?? scheduleDetail(),
  };
  server.use(
    http.get('/api/me', () => HttpResponse.json({ id: 42, name: '박준하' })),
    http.get('/api/teams', () => HttpResponse.json([{ id: 7, name: '블랙홀', myRole }])),
    http.get('/api/teams/7', () =>
      HttpResponse.json({ id: 7, name: '블랙홀', description: null, leaderName: '박준하', myRole }),
    ),
    http.get('/api/join-requests/me', () => HttpResponse.json([])),
    http.get('/api/teams/7/schedules', ({ request }) => {
      const url = new URL(request.url);
      const call = {
        status: url.searchParams.get('status') ?? 'UPCOMING',
        page: Number(url.searchParams.get('page') ?? 0),
        size: Number(url.searchParams.get('size') ?? 20),
      };
      state.listCalls.push(call);
      const custom = options.listResponse?.(call);
      if (custom) return custom;
      const all = call.status === 'DONE' ? (options.done ?? []) : (options.upcoming ?? [scheduleItem()]);
      const items = all.slice(call.page * call.size, (call.page + 1) * call.size);
      return HttpResponse.json({ items, page: call.page, size: call.size, totalCount: all.length });
    }),
    http.get('/api/schedules/:id', () => {
      state.detailCalls += 1;
      return options.detailResponse ? options.detailResponse() : HttpResponse.json(state.detail);
    }),
    http.delete('/api/schedules/:id', ({ params }) => {
      state.calls.push(`DELETE /api/schedules/${params.id}`);
      return options.deleteResponse ? options.deleteResponse() : new HttpResponse(null, { status: 204 });
    }),
    http.post('/api/schedules/:id/votes', async ({ request, params }) => {
      state.calls.push(`POST /api/schedules/${params.id}/votes`);
      state.voteBodies.push((await request.json()) as { choice: string });
      const custom = options.voteResponse?.();
      if (custom) return custom;
      return HttpResponse.json(
        { requestId: 901, status: 'PENDING' },
        { status: 202, headers: { Location: '/api/vote-requests/901' } },
      );
    }),
    http.get('/api/vote-requests/:requestId', ({ params }) => {
      state.resultCalls += 1;
      state.calls.push(`GET /api/vote-requests/${params.requestId}`);
      const next = results.length > 1 ? results.shift()! : results[0]!;
      return HttpResponse.json({
        requestId: Number(params.requestId),
        scheduleId: 12,
        choice: state.voteBodies.at(-1)?.choice ?? 'YES',
        status: next.status,
        reason: next.reason ?? null,
        arrivedAt: '2026-11-27T05:00:00Z',
        processedAt: next.status === 'PENDING' ? null : '2026-11-27T05:00:04Z',
      });
    }),
  );
  return state;
}

/** 일정 n개(1번부터). 목록 끝 이어 붙이기 테스트에서 쓴다 */
export function manySchedules(count: number): FakeScheduleItem[] {
  return Array.from({ length: count }, (_, index) => scheduleItem(100 + index, { title: `연습 ${index + 1}` }));
}

// ---- 일정 만들기와 수정, 연습실(고르기 시트) ----

export interface FakeRoomItem {
  id: number;
  name: string;
  address: string | null;
  rentalFee: number | null;
}

export const ROOM_A: FakeRoomItem = { id: 3, name: '합정 A룸', address: '서울 마포구 양화로 100', rentalFee: 15000 };
export const ROOM_B: FakeRoomItem = { id: 4, name: '신촌 B룸', address: null, rentalFee: null };

export interface ScheduleWriteOptions {
  rooms?: FakeRoomItem[];
  /** 일정 만들기, 일정 수정, 연습실 등록을 이 응답으로 바꾼다. undefined를 돌려주면 기본 응답이다 */
  createResponse?: () => Response | undefined;
  updateResponse?: () => Response | undefined;
  createRoomResponse?: () => Response | undefined;
  /** 연습실 목록을 이 응답으로 바꾼다 */
  roomsResponse?: () => Response;
}

/** 일정 만들기, 수정, 연습실 목록과 등록을 받는 서버. scheduleServer와 performanceServer를 먼저 켠 뒤 쓴다 */
export function scheduleWriteServer(options: ScheduleWriteOptions = {}) {
  const state = {
    rooms: [...(options.rooms ?? [ROOM_A, ROOM_B])],
    created: [] as Record<string, unknown>[],
    updated: [] as Record<string, unknown>[],
    roomBodies: [] as Record<string, unknown>[],
    roomListCalls: 0,
  };
  server.use(
    http.get('/api/teams/7/practice-rooms', () => {
      state.roomListCalls += 1;
      return options.roomsResponse ? options.roomsResponse() : HttpResponse.json(state.rooms);
    }),
    http.post('/api/teams/7/practice-rooms', async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>;
      state.roomBodies.push(body);
      const custom = options.createRoomResponse?.();
      if (custom) return custom;
      const room = {
        id: 9,
        teamId: 7,
        name: String(body.name),
        address: (body.address as string | null) ?? null,
        password: (body.password as string | null) ?? null,
        rentalFee: (body.rentalFee as number | null) ?? null,
        memo: (body.memo as string | null) ?? null,
        createdAt: '2026-11-27T05:00:00Z',
        updatedAt: '2026-11-27T05:00:00Z',
      };
      state.rooms = [...state.rooms, { id: 9, name: room.name, address: room.address, rentalFee: room.rentalFee }];
      return HttpResponse.json(room, { status: 201, headers: { Location: '/api/practice-rooms/9' } });
    }),
    http.post('/api/teams/7/schedules', async ({ request }) => {
      state.created.push((await request.json()) as Record<string, unknown>);
      const custom = options.createResponse?.();
      if (custom) return custom;
      return HttpResponse.json(scheduleDetail({ id: 77 }), { status: 201, headers: { Location: '/api/schedules/77' } });
    }),
    http.put('/api/schedules/12', async ({ request }) => {
      state.updated.push((await request.json()) as Record<string, unknown>);
      const custom = options.updateResponse?.();
      if (custom) return custom;
      return HttpResponse.json(scheduleDetail());
    }),
    // 만든 일정 상세(77번)
    http.get('/api/schedules/77', () => HttpResponse.json(scheduleDetail({ id: 77, title: '자유 연습' }))),
  );
  return state;
}

// ---- 참여자 목록 ----

export interface FakeParticipant {
  accountId: number;
  name: string;
  generation: number | null;
  status: MyStatus;
  vote: 'YES' | 'NO' | null;
}

/** 투표 일정의 참여자: 필수 1(박준하), 참여 1(김서연), 투표 전 2(이도윤, 최민수), 불참 1(정하늘) */
export const PARTICIPANTS: FakeParticipant[] = [
  { accountId: 42, name: '박준하', generation: 24, status: 'REQUIRED', vote: null },
  { accountId: 50, name: '김서연', generation: 23, status: 'OPTIONAL', vote: 'YES' },
  { accountId: 51, name: '이도윤', generation: null, status: 'OPTIONAL', vote: null },
  { accountId: 53, name: '최민수', generation: 22, status: 'OPTIONAL', vote: null },
  { accountId: 52, name: '정하늘', generation: 25, status: 'OPTIONAL', vote: 'NO' },
];

export interface ParticipantServerOptions {
  participants?: FakeParticipant[];
  listResponse?: () => Response;
  /** 상태 바꾸기를 이 응답으로 바꾼다. undefined를 돌려주면 기본 응답이다 */
  patchResponse?: () => Response | undefined;
}

/** 12번 일정의 참여자 목록과 상태 바꾸기를 받는 서버. scheduleServer와 performanceServer를 먼저 켠 뒤 쓴다 */
export function participantServer(options: ParticipantServerOptions = {}) {
  const state = {
    participants: [...(options.participants ?? PARTICIPANTS)],
    patched: [] as { accountId: number; body: { status: string } }[],
    listCalls: 0,
  };
  server.use(
    http.get('/api/schedules/12/participants', () => {
      state.listCalls += 1;
      return options.listResponse ? options.listResponse() : HttpResponse.json(state.participants);
    }),
    http.patch('/api/schedules/12/participants/:accountId', async ({ request, params }) => {
      const accountId = Number(params.accountId);
      const body = (await request.json()) as { status: MyStatus };
      state.patched.push({ accountId, body });
      const custom = options.patchResponse?.();
      if (custom) return custom;
      const index = state.participants.findIndex((item) => item.accountId === accountId);
      const current = state.participants[index]!;
      const next = { ...current, status: body.status, vote: body.status === 'OPTIONAL' ? null : current.vote };
      state.participants[index] = body.status === 'REQUIRED' ? { ...next, vote: null } : next;
      return HttpResponse.json(state.participants[index]);
    }),
  );
  return state;
}

// ---- 연습실 목록, 상세, 등록, 수정, 삭제(화면) ----

export interface FakeRoomDetail {
  id: number;
  teamId: number;
  name: string;
  address: string | null;
  password: string | null;
  rentalFee: number | null;
  memo: string | null;
  createdAt: string;
  updatedAt: string;
}

/** 3번 연습실 상세. 모든 값이 있다 */
export const ROOM_DETAIL: FakeRoomDetail = {
  id: 3,
  teamId: 7,
  name: '합정 A룸',
  address: '서울 마포구 양화로 100',
  password: '1234*',
  rentalFee: 15000,
  memo: '정수기 있음',
  createdAt: '2026-11-01T05:00:00Z',
  updatedAt: '2026-11-01T05:00:00Z',
};

export interface RoomServerOptions {
  rooms?: FakeRoomItem[];
  detail?: FakeRoomDetail;
  listResponse?: () => Response;
  detailResponse?: () => Response;
  /** 등록, 수정, 삭제를 이 응답으로 바꾼다. undefined를 돌려주면 기본 응답이다 */
  createResponse?: () => Response | undefined;
  updateResponse?: () => Response | undefined;
  deleteResponse?: () => Response | undefined;
}

/** 팀 7의 연습실 목록과 3번 연습실의 상세, 등록, 수정, 삭제를 받는 서버 */
export function roomServer(options: RoomServerOptions = {}) {
  const state = {
    rooms: [...(options.rooms ?? [ROOM_A, ROOM_B])],
    listCalls: 0,
    detailCalls: 0,
    created: [] as Record<string, unknown>[],
    updated: [] as Record<string, unknown>[],
    deleted: [] as number[],
  };
  server.use(
    http.get('/api/teams/7/practice-rooms', () => {
      state.listCalls += 1;
      return options.listResponse ? options.listResponse() : HttpResponse.json(state.rooms);
    }),
    http.post('/api/teams/7/practice-rooms', async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>;
      state.created.push(body);
      const custom = options.createResponse?.();
      if (custom) return custom;
      return HttpResponse.json({ ...ROOM_DETAIL, ...body, id: 9 }, { status: 201 });
    }),
    http.get('/api/practice-rooms/:id', () => {
      state.detailCalls += 1;
      return options.detailResponse ? options.detailResponse() : HttpResponse.json(options.detail ?? ROOM_DETAIL);
    }),
    http.put('/api/practice-rooms/:id', async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>;
      state.updated.push(body);
      const custom = options.updateResponse?.();
      if (custom) return custom;
      return HttpResponse.json({ ...(options.detail ?? ROOM_DETAIL), ...body });
    }),
    http.delete('/api/practice-rooms/:id', ({ params }) => {
      state.deleted.push(Number(params.id));
      return options.deleteResponse?.() ?? new HttpResponse(null, { status: 204 });
    }),
  );
  return state;
}
