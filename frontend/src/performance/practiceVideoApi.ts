import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query';
import { api } from '../api/http';

// 연습 영상 목록과 업로드 API. 08_PracticeVideo_spec.md API 명세

export interface PracticeVideoItem {
  id: number;
  songId: number;
  songName: string;
  title: string;
  uploaderAccountId: number;
  uploaderName: string;
  status: 'READY' | 'UPLOADING';
  uploadedAt: string;
  playCount: number;
  /** 내가 올렸는지 */
  mine: boolean;
  /** 내가 대상자일 때 봤는지. 대상자가 아니면 null */
  viewedByMe: boolean | null;
}

export interface VideoPage {
  items: PracticeVideoItem[];
  nextCursor: string | null;
}

/** 기간(한국 시간 날짜, YYYY-MM-DD). 둘 다 선택이다 */
export interface DateRange {
  from: string | null;
  to: string | null;
}

export interface UploadTarget {
  url: string;
  method: string;
  headers: Record<string, string>;
  expiresAt: string;
}

export interface StartedUpload {
  video: PracticeVideoItem;
  upload: UploadTarget;
}

/** 공연의 영상 목록(20개씩). 기간이 바뀌면 처음부터 다시 불러온다 */
export const videosQuery = (performanceId: number, range: DateRange | null) =>
  infiniteQueryOptions({
    queryKey: ['performances', performanceId, 'videos', range?.from ?? null, range?.to ?? null],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams();
      if (range?.from) params.set('from', range.from);
      if (range?.to) params.set('to', range.to);
      if (pageParam) params.set('cursor', pageParam);
      const query = params.toString();
      return api<VideoPage>(`/api/performances/${performanceId}/practice-videos${query ? `?${query}` : ''}`);
    },
    getNextPageParam: (page) => page.nextCursor,
  });

export const videosKey = (performanceId: number) => ['performances', performanceId, 'videos'] as const;

export function startVideoUpload(
  performanceId: number,
  input: {
    songId: number;
    title: string;
    description: string | null;
    fileSize: number;
    contentType: string;
  },
) {
  return api<StartedUpload>(`/api/performances/${performanceId}/practice-videos`, { method: 'POST', body: input });
}

export function completeVideoUpload(videoId: number) {
  return api<PracticeVideoItem>(`/api/practice-videos/${videoId}/upload-completion`, { method: 'POST' });
}

export function deleteVideo(videoId: number) {
  return api<void>(`/api/practice-videos/${videoId}`, { method: 'DELETE' });
}

/** 영상 상세. 재생 주소는 잠깐만 쓸 수 있어 만료 시각이 함께 온다 */
export interface PracticeVideoDetail extends PracticeVideoItem {
  performanceId: number;
  description: string | null;
  playback: { url: string; expiresAt: string };
}

export const videoKey = (videoId: number) => ['practice-videos', videoId] as const;

/**
 * 영상 상세. 창으로 돌아올 때마다 다시 읽지 않는다(재생 중에 주소가 바뀌지 않게). 재생 주소를 새로 받을 때만 직접 다시 읽는다
 */
export const videoQuery = (videoId: number) =>
  queryOptions({
    queryKey: videoKey(videoId),
    queryFn: () => api<PracticeVideoDetail>(`/api/practice-videos/${videoId}`),
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

export const recordVideoView = (videoId: number) =>
  api<void>(`/api/practice-videos/${videoId}/views/me`, { method: 'PUT' });

export const recordVideoPlay = (videoId: number) =>
  api<void>(`/api/practice-videos/${videoId}/plays`, { method: 'POST' });

export function updateVideo(videoId: number, input: { title: string; description: string | null }) {
  return api<PracticeVideoDetail>(`/api/practice-videos/${videoId}`, { method: 'PUT', body: input });
}

export interface VideoViews {
  targetCount: number;
  viewedCount: number;
  viewed: { accountId: number; name: string; generation: number | null; viewedAt: string }[];
  notViewed: { accountId: number; name: string; generation: number | null }[];
}

export const videoViewsQuery = (videoId: number) =>
  queryOptions({
    queryKey: [...videoKey(videoId), 'views'] as const,
    queryFn: () => api<VideoViews>(`/api/practice-videos/${videoId}/views`),
  });

export interface VideoComment {
  id: number;
  authorAccountId: number;
  authorName: string;
  content: string;
  createdAt: string;
  mine: boolean;
}

export interface VideoThread {
  id: number;
  positionSeconds: number;
  createdAt: string;
  comments: VideoComment[];
}

/** 영상의 스레드와 코멘트 전부. 서버가 시점 순, 같은 시점은 만든 순서로 준다 */
export const threadsQuery = (videoId: number) =>
  queryOptions({
    queryKey: [...videoKey(videoId), 'threads'] as const,
    queryFn: () => api<VideoThread[]>(`/api/practice-videos/${videoId}/threads`),
    refetchOnWindowFocus: false,
  });

export const createThread = (videoId: number, input: { positionSeconds: number; content: string }) =>
  api<VideoThread>(`/api/practice-videos/${videoId}/threads`, { method: 'POST', body: input });

export const replyToThread = (threadId: number, input: { content: string }) =>
  api<VideoComment>(`/api/practice-video-threads/${threadId}/comments`, { method: 'POST', body: input });
