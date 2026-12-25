import { ApiError, apiErrorOf } from '../api/apiError';
import { serverUrl } from '../platform/serverUrl';

// 앱용 로그인 API. 15_MobileApp_spec.md API 명세
// 갱신 토큰을 본문으로 주고받고, 쿠키는 싣지 않는다.

export interface AppTokens {
  accessToken: string;
  expiresIn: number;
  /** 갱신에서 10초 안의 동시 요청이면 null. 가진 토큰을 그대로 둔다 */
  refreshToken: string | null;
}

export interface AppLoginTokens extends AppTokens {
  refreshToken: string;
  newAccount: boolean;
}

/** rejected는 401뿐이다. 그 밖의 오류와 연결 실패는 unavailable이다 */
export type AppAuthResult<T> =
  { kind: 'ok'; body: T } | { kind: 'rejected' } | { kind: 'unavailable'; error: ApiError };

const networkError = () => new ApiError({ kind: 'network', status: null, code: null });

function send(path: 'token' | 'refresh' | 'logout', body: object): Promise<Response> {
  return fetch(serverUrl(`/api/auth/app/${path}`), {
    method: 'POST',
    credentials: 'omit',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

async function request<T>(path: 'token' | 'refresh', body: object): Promise<AppAuthResult<T>> {
  try {
    const response = await send(path, body);
    if (response.status === 401) return { kind: 'rejected' };
    if (!response.ok) return { kind: 'unavailable', error: await apiErrorOf(response) };
    return { kind: 'ok', body: (await response.json()) as T };
  } catch {
    // 요청을 보내지 못했거나 응답을 끝까지 받지 못했다
    return { kind: 'unavailable', error: networkError() };
  }
}

export const exchangeCode = (code: string, verifier: string) => request<AppLoginTokens>('token', { code, verifier });

export const requestAppTokens = (refreshToken: string) => request<AppTokens>('refresh', { refreshToken });

export async function revokeAppToken(refreshToken: string): Promise<void> {
  try {
    await send('logout', { refreshToken });
  } catch {
    // 서버에 닿지 못해도 이 기기에서는 로그아웃한다. 저장한 토큰은 이미 지웠다
  }
}
