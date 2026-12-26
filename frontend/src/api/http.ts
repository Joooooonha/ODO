import { expireSession, getAccessToken, refreshSession, useSession } from '../auth/session';
import { serverUrl } from '../platform/serverUrl';
import { ApiError, apiErrorOf } from './apiError';

// API 호출. 12_Account_spec.md API 명세 "공통", "로그인 상태 (화면 쪽 규칙)"

export { ApiError, type ApiErrorKind } from './apiError';

export interface ApiOptions {
  method?: string;
  /** JSON으로 보낼 본문 */
  body?: unknown;
  signal?: AbortSignal;
}

async function send(path: string, options: ApiOptions, token: string | null): Promise<Response> {
  const headers = new Headers();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (options.body !== undefined) headers.set('Content-Type', 'application/json');
  try {
    return await fetch(serverUrl(path), {
      method: options.method ?? 'GET',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: options.signal,
    });
  } catch (error) {
    if (options.signal?.aborted) throw error;
    throw new ApiError({ kind: 'network', status: null, code: null });
  }
}

async function read<T>(response: Response): Promise<T> {
  if (!response.ok) throw await apiErrorOf(response);
  if (response.status === 204) return undefined as T;
  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

/**
 * API를 부른다. 401을 받으면 갱신을 한 번 부르고 원래 요청을 다시 보낸다.
 * 여러 요청이 동시에 401을 받아도 갱신은 한 번만 부른다(refreshSession이 하나로 묶는다).
 * 갱신이 5xx나 연결 실패면 로그인 상태는 두고, 원래 요청은 그 오류로 끝낸다.
 */
export async function api<T = unknown>(path: string, options: ApiOptions = {}): Promise<T> {
  const usedToken = getAccessToken();
  const first = await send(path, options, usedToken);
  if (first.status !== 401 || useSession.getState().status !== 'authenticated') return read<T>(first);

  // 이 요청이 기다리는 동안 다른 요청이 이미 갱신했으면 갱신 없이 새 토큰으로 다시 보낸다
  if (getAccessToken() === usedToken) {
    const result = await refreshSession();
    if (result.kind === 'rejected') throw await apiErrorOf(first);
    if (result.kind === 'unavailable') throw result.error;
  }

  const retry = await send(path, options, getAccessToken());
  if (retry.status === 401) {
    expireSession();
    throw await apiErrorOf(retry);
  }
  return read<T>(retry);
}

/** 로그인 없이 부르는 GET. 로그인 정보를 싣지 않고, 갱신과 다시 보내기도 하지 않는다 */
export function fetchPublic(path: string, signal: AbortSignal): Promise<Response> {
  return fetch(serverUrl(path), { signal });
}
