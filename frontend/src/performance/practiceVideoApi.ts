import { infiniteQueryOptions } from '@tanstack/react-query';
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
