import { QueryClient } from '@tanstack/react-query';
import { ApiError } from './http';

// 서버 데이터 기본 설정. DESIGN.md 9번 "다시 불러오기", "로딩"
// - 화면에 들어올 때, 앱이 다시 앞으로 올 때 새로 읽는다. 이미 보여 주던 내용은 둔 채 바꾼다(TanStack Query의 기본 동작).
// - 다시 보내도 되는 오류(서버가 바쁨, 서버에 닿지 못함)만 한 번 더 시도한다. 4xx와 예상하지 못한 오류(500)는 바로 오류 화면이다.

function isRetryable(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false;
  return error.kind === 'network' || error.status === 503;
}

export function createQueryClient(overrides: { retryDelay?: number } = {}): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        refetchOnWindowFocus: true,
        refetchOnMount: true,
        retry: (failureCount, error) => failureCount < 1 && isRetryable(error),
        retryDelay: overrides.retryDelay ?? 1000,
      },
      mutations: {
        retry: false,
      },
    },
  });
}
