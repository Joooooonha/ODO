import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../api/http';
import { errorMessage } from '../api/errorMessage';
import { showToast } from '../ui/toast';
import { myTeamsQuery } from './currentTeam';

// 팀에 들어오는 화면이 쓰는 API. 02_TeamSpace_spec.md API 명세

/** 입장 요청 보내기와 내 입장 요청 목록의 한 항목 */
export interface JoinRequest {
  requestId: number;
  teamId: number;
  teamName: string;
  status: 'PENDING';
  requestedAt: string;
}

export interface InviteInfo {
  teamId: number;
  teamName: string;
  leaderName: string;
  description: string | null;
  myStatus: 'NONE' | 'PENDING' | 'MEMBER';
  myRequestId: number | null;
}

export const myJoinRequestsQuery = queryOptions({
  queryKey: ['join-requests', 'me'],
  queryFn: () => api<JoinRequest[]>('/api/join-requests/me'),
});

export const inviteQuery = (code: string) =>
  queryOptions({
    queryKey: ['invites', code],
    queryFn: () => api<InviteInfo>(`/api/invites/${encodeURIComponent(code)}`),
  });

export function createTeam(input: { name: string; description: string | null; generation: number | null }) {
  return api<{ id: number }>('/api/teams', { method: 'POST', body: input });
}

export function sendJoinRequest(code: string, generation: number | null) {
  return api<JoinRequest>(`/api/invites/${encodeURIComponent(code)}/join-requests`, {
    method: 'POST',
    body: { generation },
  });
}

/** 이미 처리됐거나 없는 요청 */
function isGone(error: unknown): boolean {
  return error instanceof ApiError && (error.code === 'REQUEST_NOT_PENDING' || error.code === 'REQUEST_NOT_FOUND');
}

/**
 * 내 입장 요청 취소. 확인 없이 바로 하고, 결과는 토스트로 알린다.
 * 이미 처리된 요청이면 알리고, 그사이 팀원이 됐을 수 있으니 내 팀 목록도 다시 불러온다.
 * 끝나면 요청 목록과 초대 확인을 다시 불러온다.
 */
export function useCancelJoinRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (requestId: number) => api<void>(`/api/join-requests/${requestId}`, { method: 'DELETE' }),
    onSuccess: () => showToast('입장 요청을 취소했어요'),
    onError: (error) => {
      if (isGone(error)) {
        showToast('이미 처리된 요청이에요');
        void queryClient.invalidateQueries({ queryKey: myTeamsQuery.queryKey });
      } else {
        showToast(errorMessage(error));
      }
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['join-requests'] }),
        queryClient.invalidateQueries({ queryKey: ['invites'] }),
      ]),
  });
}

// 팀 탭이 쓰는 API

export interface TeamInfo {
  id: number;
  name: string;
  description: string | null;
  leaderName: string;
  myRole: 'LEADER' | 'MEMBER';
}

export interface TeamMember {
  accountId: number;
  name: string;
  generation: number | null;
  role: 'LEADER' | 'MEMBER';
}

export interface PendingRequest {
  requestId: number;
  accountId: number;
  name: string;
  generation: number | null;
  requestedAt: string;
}

export const teamQuery = (teamId: number) =>
  queryOptions({ queryKey: ['teams', teamId, 'info'], queryFn: () => api<TeamInfo>(`/api/teams/${teamId}`) });

export const membersQuery = (teamId: number) =>
  queryOptions({
    queryKey: ['teams', teamId, 'members'],
    queryFn: () => api<TeamMember[]>(`/api/teams/${teamId}/members`),
  });

/** 팀장만 부른다 */
export const teamJoinRequestsQuery = (teamId: number) =>
  queryOptions({
    queryKey: ['teams', teamId, 'join-requests'],
    queryFn: () => api<PendingRequest[]>(`/api/teams/${teamId}/join-requests`),
  });

/** 팀장만 부른다 */
export const inviteCodeQuery = (teamId: number) =>
  queryOptions({
    queryKey: ['teams', teamId, 'invite-code'],
    queryFn: () => api<{ inviteCode: string }>(`/api/teams/${teamId}/invite-code`),
  });

/** 연습실 목록의 한 항목. 비밀번호와 메모는 목록에 없다(03_Schedule_spec.md의 연습실 목록) */
export interface PracticeRoomItem {
  id: number;
  name: string;
  address: string | null;
  rentalFee: number | null;
}

/** 팀 탭의 연습실 행은 개수만, 일정의 장소 고르기는 목록을 쓴다 */
export const practiceRoomsQuery = (teamId: number) =>
  queryOptions({
    queryKey: ['teams', teamId, 'practice-rooms'],
    queryFn: () => api<PracticeRoomItem[]>(`/api/teams/${teamId}/practice-rooms`),
  });

export const approveRequest = (teamId: number, requestId: number) =>
  api<TeamMember>(`/api/teams/${teamId}/join-requests/${requestId}/approve`, { method: 'POST' });

export const rejectRequest = (teamId: number, requestId: number) =>
  api<void>(`/api/teams/${teamId}/join-requests/${requestId}/reject`, { method: 'POST' });

export const regenerateInviteCode = (teamId: number) =>
  api<{ inviteCode: string }>(`/api/teams/${teamId}/invite-code`, { method: 'POST' });

export const updateMyGeneration = (teamId: number, generation: number | null) =>
  api<TeamMember>(`/api/teams/${teamId}/members/me`, { method: 'PATCH', body: { generation } });

/** "24기 김서연", 기수가 없으면 이름만 */
export function memberLabel({ name, generation }: { name: string; generation: number | null }): string {
  return generation === null ? name : `${generation}기 ${name}`;
}
