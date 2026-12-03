import { http, HttpResponse } from 'msw';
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
    completeCalls: 0,
  };
  server.use(
    http.get('/api/performances/3/practice-videos', ({ request }) => {
      const url = new URL(request.url);
      state.listQueries.push(url.search);
      if (options.listResponse) return options.listResponse();
      const from = url.searchParams.get('from');
      const to = url.searchParams.get('to');
      const cursor = Number(url.searchParams.get('cursor') ?? 0);
      const sorted = state.videos
        .filter((video) => (from ? seoulDate(video.uploadedAt) >= from : true))
        .filter((video) => (to ? seoulDate(video.uploadedAt) <= to : true))
        .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt) || b.id - a.id);
      const items = sorted.slice(cursor, cursor + PAGE);
      const next = cursor + PAGE < sorted.length ? String(cursor + PAGE) : null;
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
    http.post('/api/practice-videos/:id/upload-completion', ({ params }) => {
      state.calls.push(`POST /api/practice-videos/${params.id}/upload-completion`);
      state.completeCalls += 1;
      const custom = options.completeResponses?.[state.completeCalls - 1];
      if (custom) return custom();
      const video = state.videos.find((item) => String(item.id) === params.id);
      if (video) video.status = 'READY';
      return HttpResponse.json(video);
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

export const conflict = (code: string) => () => HttpResponse.json({ code }, { status: 409 });
export const unavailable = () => HttpResponse.json({ code: 'STORAGE_UNAVAILABLE' }, { status: 503 });
