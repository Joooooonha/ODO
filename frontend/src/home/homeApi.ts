import { queryOptions } from '@tanstack/react-query';
import { api } from '../api/http';

// 첫 화면 데이터. 01_Home_spec.md "API 명세"의 GET /api/home

export interface HomeNextSchedule {
  teamId: number;
  teamName: string;
  scheduleId: number;
  title: string;
  startAt: string;
  endAt: string;
  practiceRoomName: string | null;
  myStatus: 'REQUIRED' | 'OPTIONAL';
  myVote: 'YES' | null;
}

export interface HomePendingVote {
  teamId: number;
  teamName: string;
  scheduleId: number;
  title: string;
  voteDeadline: string;
}

export interface HomeUnwatchedVideo {
  teamId: number;
  teamName: string;
  performanceId: number;
  performanceName: string;
  videoId: number;
  title: string;
  songName: string;
  uploadedAt: string;
}

export interface HomeData {
  nextSchedule: HomeNextSchedule | null;
  pendingVotes: HomePendingVote[];
  unwatchedVideos: HomeUnwatchedVideo[];
}

export const homeKey = ['home'] as const;

export const homeQuery = queryOptions({
  queryKey: homeKey,
  queryFn: () => api<HomeData>('/api/home'),
});
