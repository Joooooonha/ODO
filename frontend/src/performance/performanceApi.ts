import { queryOptions } from '@tanstack/react-query';
import { api } from '../api/http';

// 공연 화면이 쓰는 API. 06_Performance_spec.md API 명세

export type PerformanceRole = 'DIRECTOR' | 'MEMBER';

/** 공연 목록의 한 항목 */
export interface PerformanceItem {
  id: number;
  name: string;
  description: string | null;
  myRole: PerformanceRole;
}

/** 공연 상세. URL에 팀이 없어 teamId를 준다 */
export interface PerformanceDetail extends PerformanceItem {
  teamId: number;
}

export const performancesQuery = (teamId: number) =>
  queryOptions({
    queryKey: ['teams', teamId, 'performances'],
    queryFn: () => api<PerformanceItem[]>(`/api/teams/${teamId}/performances`),
  });

export const performanceQuery = (performanceId: number) =>
  queryOptions({
    queryKey: ['performances', performanceId],
    queryFn: () => api<PerformanceDetail>(`/api/performances/${performanceId}`),
  });

export function createPerformance(
  teamId: number,
  input: { name: string; description: string | null; members: { accountId: number; role: PerformanceRole }[] },
) {
  return api<PerformanceDetail>(`/api/teams/${teamId}/performances`, { method: 'POST', body: input });
}

export function updatePerformance(performanceId: number, input: { name: string; description: string | null }) {
  return api<PerformanceDetail>(`/api/performances/${performanceId}`, { method: 'PUT', body: input });
}

// 곡과 명단

export interface Song {
  id: number;
  performanceId: number;
  name: string;
  directorAccountId: number;
  directorName: string;
  /** 내가 담당 디렉터인지(수정과 삭제 버튼을 보일지) */
  mine: boolean;
}

/** 공연 명단의 한 항목. 디렉터를 먼저, 같은 역할 안에서는 들어온 순서다 */
export interface RosterMember {
  accountId: number;
  name: string;
  generation: number | null;
  role: PerformanceRole;
}

export const songsQuery = (performanceId: number) =>
  queryOptions({
    queryKey: ['performances', performanceId, 'songs'],
    queryFn: () => api<Song[]>(`/api/performances/${performanceId}/songs`),
  });

export const rosterQuery = (performanceId: number) =>
  queryOptions({
    queryKey: ['performances', performanceId, 'roster'],
    queryFn: () => api<RosterMember[]>(`/api/performances/${performanceId}/members`),
  });

export const createSong = (performanceId: number, name: string) =>
  api<Song>(`/api/performances/${performanceId}/songs`, { method: 'POST', body: { name } });

export const updateSong = (songId: number, name: string) =>
  api<Song>(`/api/songs/${songId}`, { method: 'PUT', body: { name } });

export const deleteSong = (songId: number) => api<void>(`/api/songs/${songId}`, { method: 'DELETE' });

export const addRosterMembers = (performanceId: number, members: { accountId: number; role: PerformanceRole }[]) =>
  api<RosterMember[]>(`/api/performances/${performanceId}/members`, { method: 'POST', body: { members } });

export const designateDirector = (performanceId: number, accountId: number) =>
  api<RosterMember>(`/api/performances/${performanceId}/members/${accountId}`, {
    method: 'PATCH',
    body: { role: 'DIRECTOR' },
  });
