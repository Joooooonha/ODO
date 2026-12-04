import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { render } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { apiError } from './apiError';
import { createQueryClient } from '../api/queryClient';
import { createAppRouter } from '../app/router';
import { testAccessToken } from './tokens';

// 로그인이 필요한 실제 앱을 연다. API는 테스트마다 server.use(...)로 흉내 낸다

export const refreshOk = http.post('/api/auth/refresh', () =>
  HttpResponse.json({ accessToken: testAccessToken(42), expiresIn: 1800 }),
);
export const refreshFail = http.post('/api/auth/refresh', () => apiError('REFRESH_FAILED', 401));
export const teamsOk = http.get('/api/teams', () => HttpResponse.json([{ id: 7, name: '블랙홀', myRole: 'LEADER' }]));

export function openApp(path: string) {
  const queryClient = createQueryClient();
  const router = createAppRouter(createMemoryHistory({ initialEntries: [path] }), { requireLogin: true, queryClient });
  render(<RouterProvider router={router} />);
  return { router, queryClient };
}
