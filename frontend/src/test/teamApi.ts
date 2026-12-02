import { http, HttpResponse } from 'msw';
import { server } from './server';

// 팀에 들어오는 화면의 테스트에서 쓰는 API 흉내(02_TeamSpace_spec.md API 명세)

export interface FakeRequest {
  requestId: number;
  teamId: number;
  teamName: string;
  status: 'PENDING';
  requestedAt: string;
}

export const PENDING_REQUEST: FakeRequest = {
  requestId: 31,
  teamId: 9,
  teamName: '브레이킹 크루',
  status: 'PENDING',
  requestedAt: '2026-11-25T16:00:00Z', // 한국 시간 11월 26일 01:00
};

/**
 * 내 팀, 내 정보, 내 입장 요청을 가진 가짜 서버. 요청 취소가 성공하면 목록에서 빠진다.
 * calls에는 부른 API를 "메서드 경로"로 모은다.
 */
export function teamServer({
  teams = [],
  requests = [],
  cancel,
}: {
  teams?: { id: number; name: string; myRole: 'LEADER' | 'MEMBER' }[];
  requests?: FakeRequest[];
  cancel?: () => Response;
} = {}) {
  const state = { teams: [...teams], requests: [...requests], calls: [] as string[] };
  server.use(
    http.get('/api/me', () => HttpResponse.json({ id: 42, name: '박준하' })),
    http.get('/api/teams', () => HttpResponse.json(state.teams)),
    http.get('/api/join-requests/me', () => HttpResponse.json(state.requests)),
    http.delete('/api/join-requests/:requestId', ({ params }) => {
      state.calls.push(`DELETE /api/join-requests/${params.requestId}`);
      if (cancel) return cancel();
      state.requests = state.requests.filter((request) => String(request.requestId) !== params.requestId);
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return state;
}
