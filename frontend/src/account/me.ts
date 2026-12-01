import { queryOptions } from '@tanstack/react-query';
import { api } from '../api/http';

/** GET /api/me, PATCH /api/me */
export interface Me {
  id: number;
  name: string;
}

export const meQuery = queryOptions({
  queryKey: ['me'],
  queryFn: () => api<Me>('/api/me'),
});

export function updateName(name: string): Promise<Me> {
  return api<Me>('/api/me', { method: 'PATCH', body: { name } });
}
