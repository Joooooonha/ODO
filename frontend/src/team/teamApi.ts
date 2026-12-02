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
