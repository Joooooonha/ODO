import { http, HttpResponse } from 'msw';
import { apiError } from './apiError';
import { server } from './server';

// 알림 API 흉내(11_Notification_spec.md API 명세). 실시간 연결은 열어 둔 채 테스트가 이벤트를 밀어 넣는다

export interface FakeNotification {
  id: number;
  seq: number;
  type: string;
  team: { id: number; name: string };
  actor: { accountId: number; name: string } | null;
  target: { type: string; id: number; name: string | null; deleted: boolean };
  detail: { status: string } | null;
  createdAt: string;
}

/** 기본은 일정이 등록된 알림이다. 기준 시각(테스트는 한국 시간 11월 27일 14:00)으로 1시간 전이다 */
export function notification(seq: number, patch: Partial<FakeNotification> = {}): FakeNotification {
  return {
    id: 900 + seq,
    seq,
    type: 'SCHEDULE_CREATED',
    team: { id: 7, name: '블랙홀' },
    actor: { accountId: 50, name: '김서연' },
    target: { type: 'SCHEDULE', id: 55, name: '정기 연습', deleted: false },
    detail: null,
    createdAt: '2026-11-27T04:00:00Z',
    ...patch,
  };
}

/** 기본 알림함: 오늘 둘(43, 42), 어제 하나(41). 맨 위 순번은 43이다 */
export const NOTIFICATIONS: FakeNotification[] = [
  notification(43, { type: 'SCHEDULE_UPDATED' }),
  notification(42, {
    type: 'TEAM_JOIN_APPROVED',
    createdAt: '2026-11-27T02:00:00Z',
    actor: { accountId: 42, name: '박준하' },
    target: { type: 'TEAM', id: 7, name: '블랙홀', deleted: false },
  }),
  notification(41, { createdAt: '2026-11-26T11:00:00Z' }),
];

/** seq가 count부터 1까지인 알림 count개(오늘) */
export function manyNotifications(count: number): FakeNotification[] {
  return Array.from({ length: count }, (_, i) => notification(count - i));
}

export interface StreamAttempt {
  lastEventId: string | null;
  authorization: string | null;
  accept: string | null;
  aborted: boolean;
}

export interface NotificationServerOptions {
  items?: FakeNotification[];
  hasNew?: boolean;
  /** 서버가 알려 주는 다시 연결 간격(ms). 테스트가 빠르도록 작게 둔다 */
  retryMs?: number;
  /** 목록 응답을 바꾼다. 부른 순서(0부터)와 cursor를 받고, 돌려주지 않으면 기본 응답이다 */
  listResponse?: (call: number, cursor: string | null) => Response | Promise<Response> | undefined;
  deleteResponse?: (id: number) => Response | Promise<Response> | undefined;
  clearResponse?: (upTo: number) => Response | Promise<Response> | undefined;
  unseenResponse?: () => Response | undefined;
  /** 연결을 시도할 때마다 앞에서부터 하나씩 꺼내 쓰는 상태 코드. 200이거나 비면 연결된다 */
  streamStatuses?: number[];
}

/** 알림 API를 흉내 내고, 호출 기록과 실시간 연결을 다루는 손잡이를 돌려준다 */
export function notificationServer(options: NotificationServerOptions = {}) {
  const encoder = new TextEncoder();
  const items = structuredClone(options.items ?? NOTIFICATIONS).sort((a, b) => b.seq - a.seq);
  const state = {
    items,
    listCalls: [] as { cursor: string | null }[],
    unseenCalls: 0,
    deleted: [] as number[],
    cleared: [] as number[],
    opened: [] as number[],
    streams: [] as StreamAttempt[],
    streamAttempts: 0,
    controllers: [] as (ReadableStreamDefaultController<Uint8Array> | null)[],
  };
  const statuses = [...(options.streamStatuses ?? [])];

  function current() {
    const controller = state.controllers.at(-1);
    if (!controller) throw new Error('열려 있는 실시간 연결이 없다');
    return controller;
  }

  server.use(
    http.get('/api/notifications/unseen', () => {
      state.unseenCalls += 1;
      return options.unseenResponse?.() ?? HttpResponse.json({ hasNew: options.hasNew ?? false });
    }),
    http.put('/api/notifications/opened', async ({ request }) => {
      const body = (await request.json()) as { seq: number };
      state.opened.push(body.seq);
      return new HttpResponse(null, { status: 204 });
    }),
    http.get('/api/notifications/stream', ({ request }) => {
      state.streamAttempts += 1;
      const status = statuses.shift() ?? 200;
      if (status !== 200) return apiError('X', status);
      const attempt: StreamAttempt = {
        lastEventId: request.headers.get('Last-Event-ID'),
        authorization: request.headers.get('Authorization'),
        accept: request.headers.get('Accept'),
        aborted: false,
      };
      state.streams.push(attempt);
      request.signal.addEventListener('abort', () => {
        attempt.aborted = true;
      });
      const index = state.controllers.length;
      state.controllers.push(null);
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          state.controllers[index] = controller;
          // 진짜 서버도 연결하자마자 다시 연결 간격을 보낸다(응답이 바로 시작되게 하는 역할도 한다)
          controller.enqueue(encoder.encode(`retry: ${options.retryMs ?? 20}\n\n`));
        },
      });
      return new HttpResponse(body, { headers: { 'Content-Type': 'text/event-stream' } });
    }),
    http.get('/api/notifications', ({ request }) => {
      const cursor = new URL(request.url).searchParams.get('cursor');
      const call = state.listCalls.length;
      state.listCalls.push({ cursor });
      const custom = options.listResponse?.(call, cursor);
      if (custom) return custom;
      const older = state.items.filter((item) => cursor === null || item.seq < Number(cursor));
      const page = older.slice(0, 20);
      const nextCursor = older.length > 20 ? page[page.length - 1]!.seq : null;
      return HttpResponse.json({ items: page, nextCursor });
    }),
    http.delete('/api/notifications/:id', async ({ params }) => {
      const id = Number(params.id);
      state.deleted.push(id);
      const custom = await options.deleteResponse?.(id);
      if (custom) return custom;
      const at = state.items.findIndex((item) => item.id === id);
      if (at >= 0) state.items.splice(at, 1);
      return new HttpResponse(null, { status: 204 });
    }),
    http.delete('/api/notifications', async ({ request }) => {
      const upTo = Number(new URL(request.url).searchParams.get('upTo'));
      state.cleared.push(upTo);
      const custom = await options.clearResponse?.(upTo);
      if (custom) return custom;
      state.items = state.items.filter((item) => item.seq > upTo);
      return new HttpResponse(null, { status: 204 });
    }),
  );

  const format = (item: FakeNotification) => `id: ${item.seq}\nevent: notification\ndata: ${JSON.stringify(item)}\n\n`;

  return {
    get items() {
      return state.items;
    },
    get listCalls() {
      return state.listCalls;
    },
    get unseenCalls() {
      return state.unseenCalls;
    },
    get deleted() {
      return state.deleted;
    },
    get cleared() {
      return state.cleared;
    },
    get opened() {
      return state.opened;
    },
    /** 실시간 연결이 열린 기록(연결에 성공한 것만) */
    get streams() {
      return state.streams;
    },
    /** 연결을 시도한 횟수(실패한 시도 포함) */
    get streamAttempts() {
      return state.streamAttempts;
    },
    /** 알림 하나가 새로 생겨 실시간으로 온다. 알림함에도 들어간다 */
    push(item: FakeNotification) {
      state.items = [item, ...state.items.filter((other) => other.seq !== item.seq)].sort((a, b) => b.seq - a.seq);
      current().enqueue(encoder.encode(format(item)));
    },
    /** 알림함에는 넣지 않고 연결에 같은 알림을 한 번 더 보낸다(다시 연결할 때 겹쳐 오는 경우) */
    pushAgain(item: FakeNotification) {
      current().enqueue(encoder.encode(format(item)));
    },
    /** 글자를 그대로 보낸다 */
    pushRaw(text: string) {
      current().enqueue(encoder.encode(text));
    },
    /** 알림 하나를 줄바꿈 방식을 바꿔 보낸다(알림함에도 넣는다) */
    pushWithNewline(item: FakeNotification, newline: '\r\n' | '\r') {
      state.items = [item, ...state.items].sort((a, b) => b.seq - a.seq);
      const text = format(item).replace(/\n/g, newline);
      current().enqueue(encoder.encode(text));
    },
    /** 조각으로 나눠 보낸다. 조각 사이에 잠깐 쉬어 읽는 쪽이 따로따로 받게 한다. 알림함에도 넣는다 */
    async pushInChunks(item: FakeNotification, cut: (bytes: Uint8Array) => number[]) {
      state.items = [item, ...state.items].sort((a, b) => b.seq - a.seq);
      const bytes = encoder.encode(format(item));
      const points = [0, ...cut(bytes), bytes.length];
      for (let i = 0; i < points.length - 1; i += 1) {
        current().enqueue(bytes.slice(points[i], points[i + 1]));
        await new Promise((resolve) => setTimeout(resolve, 15));
      }
    },
    /** 서버가 연결을 닫는다 */
    close() {
      current().close();
    },
    /** 서버가 reset을 보내고 연결을 닫는다 */
    reset() {
      current().enqueue(encoder.encode('event: reset\ndata: {}\n\n'));
      current().close();
    },
  };
}

/** 실시간 연결로 오는 알림 하나의 글자(테스트가 여러 개를 한 덩어리로 보낼 때 쓴다) */
export function eventText(item: FakeNotification): string {
  return `id: ${item.seq}\nevent: notification\ndata: ${JSON.stringify(item)}\n\n`;
}
