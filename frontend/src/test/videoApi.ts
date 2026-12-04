import { http, HttpResponse } from 'msw';
import { apiError } from './apiError';
import { server } from './server';

// 연습 영상 목록과 업로드 API 흉내(08_PracticeVideo_spec.md API 명세). 3번 공연, 내 계정은 42번이다

export interface FakeVideo {
  id: number;
  songId: number;
  songName: string;
  title: string;
  uploaderAccountId: number;
  uploaderName: string;
  status: 'READY' | 'UPLOADING';
  uploadedAt: string;
  playCount: number;
  mine: boolean;
  viewedByMe: boolean | null;
}

const by50 = { uploaderAccountId: 50, uploaderName: '김서연', mine: false } as const;
const by42 = { uploaderAccountId: 42, uploaderName: '박준하', mine: true, viewedByMe: null } as const;

/** 한국 시간 11월 26일 19:00, 내가 대상자이고 안 봄 */
export const VIDEO_31: FakeVideo = {
  id: 31,
  songId: 13,
  songName: 'Supernova',
  title: 'Supernova 후렴 정면',
  ...by50,
  status: 'READY',
  uploadedAt: '2026-11-26T10:00:00Z',
  playCount: 14,
  viewedByMe: false,
};
/** 한국 시간 11월 26일 10:00, 봄 */
export const VIDEO_30: FakeVideo = {
  id: 30,
  songId: 13,
  songName: 'Supernova',
  title: 'Supernova 1절',
  ...by50,
  status: 'READY',
  uploadedAt: '2026-11-26T01:00:00Z',
  playCount: 3,
  viewedByMe: true,
};
/** UTC로는 25일이지만 한국 시간으로는 26일 01:00. 날짜 묶음은 한국 시간으로 나눈다 */
export const VIDEO_28: FakeVideo = {
  id: 28,
  songId: 13,
  songName: 'Supernova',
  title: '자정 넘어 올린 영상',
  ...by50,
  status: 'READY',
  uploadedAt: '2026-11-25T16:00:00Z',
  playCount: 0,
  viewedByMe: true,
};
/** 한국 시간 11월 25일, 내가 올림 */
export const VIDEO_29: FakeVideo = {
  id: 29,
  songId: 12,
  songName: 'Hype Boy (Remix)',
  title: 'Hype Boy 1절 정면',
  ...by42,
  status: 'READY',
  uploadedAt: '2026-11-25T05:00:00Z',
  playCount: 0,
};
/** 내가 올리는 중(다른 기기에서 시작했거나 앱을 다시 연 경우) */
export const VIDEO_40: FakeVideo = {
  id: 40,
  songId: 12,
  songName: 'Hype Boy (Remix)',
  title: 'Hype Boy 후렴',
  ...by42,
  status: 'UPLOADING',
  uploadedAt: '2026-11-30T05:00:00Z',
  playCount: 0,
};

export const DEFAULT_VIDEOS = [VIDEO_31, VIDEO_30, VIDEO_28, VIDEO_29];

const PAGE = 20;

// 08_PracticeVideo_spec.md: nextCursor는 화면이 해석하지 않는 문자열이다(서버만 읽는다). 가짜도 안을 알 수 없게 만든다
const encodeCursor = (offset: number) =>
  btoa(`fake-cursor|${offset}`).replaceAll('=', '').replaceAll('+', '-').replaceAll('/', '_');
function decodeCursor(cursor: string): number | null {
  try {
    const [tag, offset] = atob(cursor.replaceAll('-', '+').replaceAll('_', '/')).split('|');
    return tag === 'fake-cursor' && Number.isInteger(Number(offset)) ? Number(offset) : null;
  } catch {
    return null;
  }
}
const seoulDate = (instant: string) => new Date(new Date(instant).getTime() + 9 * 3600_000).toISOString().slice(0, 10);

interface Options {
  videos?: FakeVideo[];
  /** 업로드 시작을 이 응답으로 바꾼다 */
  startResponse?: () => Response;
  /** 업로드 완료를 부른 차례대로 이 응답을 쓴다. 비면(또는 다 쓰면) 성공이다 */
  completeResponses?: (() => Response)[];
  deleteResponse?: () => Response;
  /** 목록을 이 응답으로 바꾼다 */
  listResponse?: () => Response;
  /** 영상 상세를 부른 차례대로 이 응답을 쓴다. 비면(또는 다 쓰면) 그 영상의 상세다 */
  detailResponses?: (() => Response)[];
  /** 상세의 재생 주소 만료 시각(기본은 한참 뒤) */
  expiresAt?: string;
  /** 영상 번호마다 설명(기본은 31번에 "0:40부터 대형 이동", 나머지는 없음) */
  descriptions?: Record<number, string | null>;
  recordViewResponse?: () => Response;
  recordPlayResponse?: () => Response;
  updateResponse?: () => Response;
  viewsResponse?: () => Response;
  /** 영상의 스레드(기본은 THREADS) */
  threads?: FakeThread[];
  /** 코멘트 목록을 이 응답으로 바꾼다 */
  threadsResponse?: () => Response;
  /** 스레드 만들기와 답하기를 이 응답으로 바꾼다 */
  createThreadResponse?: () => Response;
  replyResponse?: () => Response;
}

/** 3번 공연의 연습 영상 서버. calls에는 부른 API를, bodies에는 보낸 본문을 모은다 */
export function videoServer(options: Options = {}) {
  let nextId = 50;
  const state = {
    videos: (options.videos ?? DEFAULT_VIDEOS).map((video) => ({ ...video })),
    calls: [] as string[],
    bodies: [] as unknown[],
    /** 목록을 부른 쿼리(?뒤)를 모은다 */
    listQueries: [] as string[],
    /** 목록 응답이 돌려준 nextCursor(화면이 그대로 다시 보내는지 보려고) */
    cursors: [] as string[],
    completeCalls: 0,
    detailCalls: 0,
    /** 상세를 부를 때마다 받은 재생 주소(주소를 바꿔 받았는지 보려고 부른 번호를 붙인다) */
    playbackUrls: [] as string[],
    views: { ...VIEWS } as ViewsBody,
    threads: structuredClone(options.threads ?? THREADS) as FakeThread[],
    /** 코멘트 목록을 부른 횟수 */
    threadCalls: 0,
    /** 스레드 만들기로 보낸 본문 */
    threadBodies: [] as { positionSeconds: number; content: string }[],
    /** 답하기로 보낸 스레드 번호와 본문 */
    replies: [] as { threadId: number; content: string }[],
  };
  let nextThreadId = 600;
  let nextCommentId = 9100;
  server.use(
    http.get('/api/performances/3/practice-videos', ({ request }) => {
      const url = new URL(request.url);
      state.listQueries.push(url.search);
      if (options.listResponse) return options.listResponse();
      const from = url.searchParams.get('from');
      const to = url.searchParams.get('to');
      const cursorParam = url.searchParams.get('cursor');
      const cursor = cursorParam === null ? 0 : decodeCursor(cursorParam);
      if (cursor === null) return apiError('INVALID_CURSOR', 400);
      const sorted = state.videos
        .filter((video) => (from ? seoulDate(video.uploadedAt) >= from : true))
        .filter((video) => (to ? seoulDate(video.uploadedAt) <= to : true))
        .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt) || b.id - a.id);
      const items = sorted.slice(cursor, cursor + PAGE);
      const next = cursor + PAGE < sorted.length ? encodeCursor(cursor + PAGE) : null;
      if (next) state.cursors.push(next);
      return HttpResponse.json({ items, nextCursor: next });
    }),
    http.post('/api/performances/3/practice-videos', async ({ request }) => {
      state.calls.push('POST /api/performances/3/practice-videos');
      const body = (await request.json()) as { songId: number; title: string; contentType: string };
      state.bodies.push(body);
      if (options.startResponse) return options.startResponse();
      const id = nextId++;
      const video: FakeVideo = {
        id,
        songId: body.songId,
        songName: body.songId === 12 ? 'Hype Boy (Remix)' : 'Supernova',
        title: body.title,
        ...by42,
        status: 'UPLOADING',
        uploadedAt: '2026-11-30T10:00:00Z',
        playCount: 0,
      };
      state.videos.push(video);
      return HttpResponse.json(
        {
          video,
          upload: {
            url: `https://r2.example/upload/${id}`,
            method: 'PUT',
            headers: { 'Content-Type': body.contentType },
            expiresAt: '2026-11-30T10:30:00Z',
          },
        },
        { status: 201, headers: { Location: `/api/practice-videos/${id}` } },
      );
    }),
    http.get('/api/practice-videos/:id', ({ params }) => {
      state.calls.push(`GET /api/practice-videos/${params.id}`);
      state.detailCalls += 1;
      const custom = options.detailResponses?.[state.detailCalls - 1];
      if (custom) return custom();
      const video = state.videos.find((item) => String(item.id) === params.id);
      if (!video) return apiError('PRACTICE_VIDEO_NOT_FOUND', 404);
      const url = `https://r2.example/play/${video.id}?n=${state.detailCalls}`;
      state.playbackUrls.push(url);
      return HttpResponse.json(detailOf(video, options, url));
    }),
    http.put('/api/practice-videos/:id/views/me', ({ params }) => {
      state.calls.push(`PUT /api/practice-videos/${params.id}/views/me`);
      return options.recordViewResponse ? options.recordViewResponse() : new HttpResponse(null, { status: 204 });
    }),
    http.post('/api/practice-videos/:id/plays', ({ params }) => {
      state.calls.push(`POST /api/practice-videos/${params.id}/plays`);
      return options.recordPlayResponse ? options.recordPlayResponse() : new HttpResponse(null, { status: 204 });
    }),
    http.put('/api/practice-videos/:id', async ({ request, params }) => {
      state.calls.push(`PUT /api/practice-videos/${params.id}`);
      const body = (await request.json()) as { title: string; description: string | null };
      state.bodies.push(body);
      if (options.updateResponse) return options.updateResponse();
      const video = state.videos.find((item) => String(item.id) === params.id)!;
      video.title = body.title;
      return HttpResponse.json(
        detailOf(video, { ...options, descriptions: { [video.id]: body.description } }, 'https://r2.example/play/x'),
      );
    }),
    http.get('/api/practice-videos/:id/views', ({ params }) => {
      state.calls.push(`GET /api/practice-videos/${params.id}/views`);
      return options.viewsResponse ? options.viewsResponse() : HttpResponse.json(state.views);
    }),
    http.get('/api/practice-videos/:id/threads', ({ params }) => {
      state.calls.push(`GET /api/practice-videos/${params.id}/threads`);
      state.threadCalls += 1;
      if (options.threadsResponse) return options.threadsResponse();
      return HttpResponse.json(state.threads);
    }),
    http.post('/api/practice-videos/:id/threads', async ({ request, params }) => {
      state.calls.push(`POST /api/practice-videos/${params.id}/threads`);
      const body = (await request.json()) as { positionSeconds: number; content: string };
      state.threadBodies.push(body);
      if (options.createThreadResponse) return options.createThreadResponse();
      const thread: FakeThread = {
        id: nextThreadId++,
        positionSeconds: body.positionSeconds,
        createdAt: '2026-11-27T05:00:00Z',
        comments: [
          {
            id: nextCommentId++,
            authorAccountId: 42,
            authorName: '박준하',
            content: body.content.trim(),
            createdAt: '2026-11-27T05:00:00Z',
            mine: true,
          },
        ],
      };
      return HttpResponse.json(thread, { status: 201 });
    }),
    http.post('/api/practice-video-threads/:threadId/comments', async ({ request, params }) => {
      state.calls.push(`POST /api/practice-video-threads/${params.threadId}/comments`);
      const body = (await request.json()) as { content: string };
      state.replies.push({ threadId: Number(params.threadId), content: body.content });
      if (options.replyResponse) return options.replyResponse();
      return HttpResponse.json(
        {
          id: nextCommentId++,
          authorAccountId: 42,
          authorName: '박준하',
          content: body.content.trim(),
          createdAt: '2026-11-27T05:00:00Z',
          mine: true,
        },
        { status: 201 },
      );
    }),
    http.post('/api/practice-videos/:id/upload-completion', ({ params }) => {
      state.calls.push(`POST /api/practice-videos/${params.id}/upload-completion`);
      state.completeCalls += 1;
      const custom = options.completeResponses?.[state.completeCalls - 1];
      if (custom) return custom();
      const video = state.videos.find((item) => String(item.id) === params.id);
      if (!video) return apiError('PRACTICE_VIDEO_NOT_FOUND', 404);
      video.status = 'READY';
      // 08_PracticeVideo_spec.md "업로드 완료": 응답은 영상 상세와 같은 형식이다
      return HttpResponse.json(detailOf(video, options, `https://r2.example/play/${video.id}`));
    }),
    http.delete('/api/practice-videos/:id', ({ params }) => {
      state.calls.push(`DELETE /api/practice-videos/${params.id}`);
      if (options.deleteResponse) return options.deleteResponse();
      state.videos = state.videos.filter((item) => String(item.id) !== params.id);
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return state;
}

export const conflict = (code: string) => () => apiError(code, 409);
export const unavailable = () => apiError('STORAGE_UNAVAILABLE', 503);

/** 시청 현황 응답 */
export interface ViewsBody {
  targetCount: number;
  viewedCount: number;
  viewed: { accountId: number; name: string; generation: number | null; viewedAt: string }[];
  notViewed: { accountId: number; name: string; generation: number | null }[];
}

/** 대상 4명 중 3명이 봄(75%). 안 본 사람 1명 */
export const VIEWS: ViewsBody = {
  targetCount: 4,
  viewedCount: 3,
  viewed: [
    { accountId: 51, name: '김지수', generation: 25, viewedAt: '2026-11-26T11:02:00Z' },
    { accountId: 52, name: '최민수', generation: null, viewedAt: '2026-11-26T12:30:00Z' },
    { accountId: 53, name: '한유진', generation: 24, viewedAt: '2026-11-27T01:00:00Z' },
  ],
  notViewed: [{ accountId: 60, name: '이서연', generation: 26 }],
};

const DEFAULT_DESCRIPTIONS: Record<number, string | null> = { 31: '0:40부터 대형 이동' };

function detailOf(video: FakeVideo, options: Options, url: string) {
  const descriptions = { ...DEFAULT_DESCRIPTIONS, ...options.descriptions };
  return {
    ...video,
    performanceId: 3,
    description: descriptions[video.id] ?? null,
    playback: { url, expiresAt: options.expiresAt ?? '2099-01-01T00:00:00Z' },
  };
}

export interface FakeComment {
  id: number;
  authorAccountId: number;
  authorName: string;
  content: string;
  createdAt: string;
  mine: boolean;
}

export interface FakeThread {
  id: number;
  positionSeconds: number;
  createdAt: string;
  comments: FakeComment[];
}

/**
 * 영상 31의 코멘트. 시점 순이다(서버가 이 순서로 준다). 공연 명단(performanceApi)의 사람들이 쓴 것이다.
 * 기준 시각(테스트는 한국 시간 11월 27일 14:00)으로 8초 스레드는 "1시간 전", 42초 스레드는 "어제"다
 */
export const THREADS: FakeThread[] = [
  {
    id: 502,
    positionSeconds: 8,
    createdAt: '2026-11-27T04:00:00Z',
    comments: [
      {
        id: 9003,
        authorAccountId: 50,
        authorName: '김서연',
        content: '시작 박자가 헷갈려요',
        createdAt: '2026-11-27T04:00:00Z',
        mine: false,
      },
    ],
  },
  {
    id: 501,
    positionSeconds: 42,
    createdAt: '2026-11-26T11:00:00Z',
    comments: [
      {
        id: 9001,
        authorAccountId: 60,
        authorName: '정하늘',
        content: '여기 팔 각도가 어떻게 돼요?',
        createdAt: '2026-11-26T11:00:00Z',
        mine: false,
      },
      {
        id: 9002,
        authorAccountId: 42,
        authorName: '박준하',
        content: '45도로 들어요 🙆',
        createdAt: '2026-11-26T11:05:00Z',
        mine: true,
      },
    ],
  },
];

/** 코멘트 하나짜리 스레드 */
export function threadAt(id: number, positionSeconds: number, content = `${positionSeconds}초 코멘트`): FakeThread {
  return {
    id,
    positionSeconds,
    createdAt: '2026-11-26T11:00:00Z',
    comments: [
      {
        id: id * 10,
        authorAccountId: 50,
        authorName: '김서연',
        content,
        createdAt: '2026-11-26T11:00:00Z',
        mine: false,
      },
    ],
  };
}
