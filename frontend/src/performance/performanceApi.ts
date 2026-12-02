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
