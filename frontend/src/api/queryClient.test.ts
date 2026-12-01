import { describe, expect, it } from 'vitest';
import { ApiError } from './http';
import { createQueryClient } from './queryClient';

// DESIGN.md 9번 "다시 불러오기": 앱이 다시 앞으로 오면 새로 읽고, 기존 내용은 둔 채 바꾼다

function countCalls(error: ApiError) {
  let calls = 0;
  const queryFn = () => {
    calls += 1;
    return Promise.reject(error);
  };
  return { queryFn, calls: () => calls };
}

describe('서버 데이터 기본 설정', () => {
  it('앱이 다시 앞으로 오거나 화면에 다시 들어오면 새로 읽는다', () => {
    const defaults = createQueryClient().getDefaultOptions().queries;
    expect(defaults?.refetchOnWindowFocus).toBe(true);
    expect(defaults?.refetchOnMount).toBe(true);
  });

  it.each([
    ['찾을 수 없음(404)', new ApiError({ kind: 'http', status: 404, code: 'TEAM_NOT_FOUND' })],
    ['권한 없음(403)', new ApiError({ kind: 'http', status: 403, code: 'NOT_TEAM_LEADER' })],
    ['예상하지 못한 오류(500)', new ApiError({ kind: 'http', status: 500, code: null })],
  ])('%s는 다시 시도하지 않는다', async (_, error) => {
    const client = createQueryClient({ retryDelay: 0 });
    const { queryFn, calls } = countCalls(error);
    await client.fetchQuery({ queryKey: ['x'], queryFn }).catch(() => {});
    expect(calls()).toBe(1);
  });

  it.each([
    ['서버가 바쁨(503 SERVER_BUSY)', new ApiError({ kind: 'http', status: 503, code: 'SERVER_BUSY' })],
    ['서버에 닿지 못함', new ApiError({ kind: 'network', status: null, code: null })],
  ])('%s는 한 번 더 시도한다', async (_, error) => {
    const client = createQueryClient({ retryDelay: 0 });
    const { queryFn, calls } = countCalls(error);
    await client.fetchQuery({ queryKey: ['x'], queryFn }).catch(() => {});
    expect(calls()).toBe(2);
  });
});
