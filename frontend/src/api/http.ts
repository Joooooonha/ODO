import { expireSession, getAccessToken, refreshAccessToken, useSession } from '../auth/session';

// API 호출. 12_Account_spec.md API 명세 "공통", "로그인 상태 (화면 쪽 규칙)"

export type ApiErrorKind = 'http' | 'network';

/** API 오류. 화면은 code로 나눈다(서버의 message는 개발자용이라 보여 주지 않는다) */
export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  /** HTTP 상태. 서버에 닿지 못했으면 null */
  readonly status: number | null;
  /** 오류 본문의 code. 본문이 없거나 JSON이 아니면 null */
  readonly code: string | null;

  constructor({ kind, status, code }: { kind: ApiErrorKind; status: number | null; code: string | null }) {
    super(code ?? (kind === 'network' ? 'NETWORK_ERROR' : `HTTP_${status}`));
    this.name = 'ApiError';
    this.kind = kind;
    this.status = status;
    this.code = code;
  }
}

export interface ApiOptions {
  method?: string;
  /** JSON으로 보낼 본문 */
  body?: unknown;
  signal?: AbortSignal;
}

function apiUrl(path: string): string {
  return new URL(path, window.location.origin).toString();
}

async function send(path: string, options: ApiOptions, token: string | null): Promise<Response> {
  const headers = new Headers();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (options.body !== undefined) headers.set('Content-Type', 'application/json');
  try {
    return await fetch(apiUrl(path), {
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

async function errorOf(response: Response): Promise<ApiError> {
  let code: string | null = null;
  try {
    const body = (await response.json()) as { code?: unknown };
    if (typeof body.code === 'string') code = body.code;
  } catch {
    // 본문이 없거나 JSON이 아니다
  }
  return new ApiError({ kind: 'http', status: response.status, code });
}

async function read<T>(response: Response): Promise<T> {
  if (!response.ok) throw await errorOf(response);
  if (response.status === 204) return undefined as T;
  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

/**
 * API를 부른다. 401을 받으면 갱신을 한 번 부르고 원래 요청을 다시 보낸다.
 * 여러 요청이 동시에 401을 받아도 갱신은 한 번만 부른다(refreshAccessToken이 하나로 묶는다).
 */
export async function api<T = unknown>(path: string, options: ApiOptions = {}): Promise<T> {
  const usedToken = getAccessToken();
  const first = await send(path, options, usedToken);
  if (first.status !== 401 || useSession.getState().status !== 'authenticated') return read<T>(first);

  // 이 요청이 기다리는 동안 다른 요청이 이미 갱신했으면 갱신 없이 새 토큰으로 다시 보낸다
  const refreshed = getAccessToken() !== usedToken || (await refreshAccessToken());
  if (!refreshed) throw await errorOf(first);

  const retry = await send(path, options, getAccessToken());
  if (retry.status === 401) {
    expireSession();
    throw await errorOf(retry);
  }
  return read<T>(retry);
}
