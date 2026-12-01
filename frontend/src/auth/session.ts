import { create } from 'zustand';
import { ApiError, apiErrorOf } from '../api/apiError';

// 로그인 상태. 12_Account_spec.md "로그인 상태 (화면 쪽 규칙)", 설계의 "토큰", "브라우저 저장 위치"
// - 접근 토큰은 이 모듈의 메모리에만 둔다. 화면에는 로그인 여부와 계정 ID만 알린다.
// - 갱신 토큰은 HttpOnly 쿠키(ODO_RT)라 JS가 읽지 않는다. 갱신과 로그아웃 요청에 쿠키를 실어 보낸다.
// - 갱신에서 로그인 만료로 보는 것은 401(REFRESH_FAILED)뿐이다. 5xx와 연결 실패는 로그인 상태를 둔다(PR 22 리뷰).
//   연결 실패는 서버가 토큰을 바꾼 뒤 응답만 유실됐을 수 있어, 첫 재시도를 서버의 유예 10초 안에 한다.

/**
 * unknown: 앱을 열 때의 갱신 전
 * authenticated: 로그인함
 * anonymous: 로그인하지 않음(갱신이 거절됨, 로그아웃, 만료)
 * unavailable: 앱을 열 때 갱신을 확인하지 못함(5xx, 연결 실패). 로그인 화면 대신 "불러오지 못했어요"를 보여 준다
 */
export type SessionStatus = 'unknown' | 'authenticated' | 'anonymous' | 'unavailable';
export type SessionEndReason = 'logout' | 'expired';

interface SessionState {
  status: SessionStatus;
  accountId: number | null;
  /** status가 unavailable일 때 그 원인 */
  startError: ApiError | null;
}

/** 화면이 구독하는 로그인 상태 */
export const useSession = create<SessionState>()(() => ({ status: 'unknown', accountId: null, startError: null }));

/** 만료 몇 초 전에 미리 갱신할지 */
const REFRESH_BEFORE_EXPIRY_SECONDS = 60;
/** 쓰는 도중의 갱신이 서버 오류나 연결 실패면 첫 재시도까지의 간격. 응답이 유실됐을 때 서버의 유예 10초 안에 닿게 한다 */
const FIRST_RETRY_AFTER_UNAVAILABLE_MS = 3_000;
/** 첫 재시도도 실패하면 그다음부터의 간격 */
const RETRY_AFTER_UNAVAILABLE_MS = 30_000;

/** 갱신 결과. rejected는 401(REFRESH_FAILED)뿐이고, 그 밖의 오류는 unavailable이다 */
export type RefreshResult =
  | { kind: 'ok'; accessToken: string; expiresIn: number }
  | { kind: 'rejected' }
  | { kind: 'unavailable'; error: ApiError };

let accessToken: string | null = null;
let startPromise: Promise<boolean> | null = null;
let refreshPromise: Promise<RefreshResult> | null = null;
let refreshTimer: ReturnType<typeof setTimeout> | null = null;
/** 쓰는 도중의 갱신이 연달아 실패한 횟수. 성공하거나 로그인이 끝나면 0으로 돌린다 */
let unavailableStreak = 0;
const endListeners = new Set<(reason: SessionEndReason) => void>();

function apiUrl(path: string): string {
  return new URL(path, window.location.origin).toString();
}

async function requestRefresh(): Promise<RefreshResult> {
  let response: Response;
  try {
    response = await fetch(apiUrl('/api/auth/refresh'), { method: 'POST', credentials: 'include' });
  } catch {
    return { kind: 'unavailable', error: new ApiError({ kind: 'network', status: null, code: null }) };
  }
  if (response.status === 401) return { kind: 'rejected' };
  if (!response.ok) return { kind: 'unavailable', error: await apiErrorOf(response) };
  const body = (await response.json()) as { accessToken: string; expiresIn: number };
  return { kind: 'ok', accessToken: body.accessToken, expiresIn: body.expiresIn };
}

/** 접근 토큰 본문의 sub(계정 ID)를 읽는다. 서명 확인은 서버가 한다 */
function accountIdOf(token: string): number | null {
  try {
    const payload = token.split('.')[1];
    if (!payload) return null;
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
    const id = Number((JSON.parse(json) as { sub?: unknown }).sub);
    return Number.isSafeInteger(id) && id > 0 ? id : null;
  } catch {
    return null;
  }
}

function clearTimer() {
  if (refreshTimer !== null) clearTimeout(refreshTimer);
  refreshTimer = null;
}

function scheduleRefresh(delayMs: number) {
  clearTimer();
  refreshTimer = setTimeout(() => {
    refreshTimer = null;
    void refreshAccessToken();
  }, delayMs);
}

function applyToken(token: string, expiresIn: number) {
  accessToken = token;
  unavailableStreak = 0;
  useSession.setState({ status: 'authenticated', accountId: accountIdOf(token), startError: null });
  scheduleRefresh(Math.max(0, expiresIn - REFRESH_BEFORE_EXPIRY_SECONDS) * 1000);
}

function endSession(reason: SessionEndReason) {
  const wasAuthenticated = useSession.getState().status === 'authenticated';
  accessToken = null;
  unavailableStreak = 0;
  clearTimer();
  useSession.setState({ status: 'anonymous', accountId: null, startError: null });
  if (wasAuthenticated || reason === 'logout') endListeners.forEach((listener) => listener(reason));
}

/** API 요청에 붙일 접근 토큰. 로그인하지 않았으면 null */
export function getAccessToken(): string | null {
  return accessToken;
}

/** 앱을 열 때 한 번 갱신을 부른다. 여러 번 불러도 처음 결과를 돌려준다 */
export function startSession(): Promise<boolean> {
  startPromise ??= requestRefresh().then((result) => {
    if (result.kind === 'ok') {
      applyToken(result.accessToken, result.expiresIn);
      return true;
    }
    if (result.kind === 'rejected') {
      useSession.setState({ status: 'anonymous', accountId: null, startError: null });
    } else {
      useSession.setState({ status: 'unavailable', accountId: null, startError: result.error });
    }
    return false;
  });
  return startPromise;
}

/** "불러오지 못했어요"에서 다시 불러오기: 앱을 열 때의 갱신을 다시 부른다 */
export function retryStartSession(): Promise<boolean> {
  if (useSession.getState().status === 'unavailable') startPromise = null;
  return startSession();
}

/**
 * 쓰는 도중의 갱신(401을 받았을 때, 만료 전 미리). 동시에 여러 번 불러도 갱신은 한 번만 부른다.
 * 401이면 로그인 만료로 끝낸다. 5xx나 연결 실패면 로그인 상태는 두고 다시 시도한다(첫 재시도는 3초 뒤, 그다음은 30초마다).
 */
export function refreshSession(): Promise<RefreshResult> {
  refreshPromise ??= requestRefresh()
    .then((result) => {
      if (result.kind === 'ok') {
        applyToken(result.accessToken, result.expiresIn);
      } else if (result.kind === 'rejected') {
        endSession('expired');
      } else if (useSession.getState().status === 'authenticated') {
        unavailableStreak += 1;
        scheduleRefresh(unavailableStreak === 1 ? FIRST_RETRY_AFTER_UNAVAILABLE_MS : RETRY_AFTER_UNAVAILABLE_MS);
      }
      return result;
    })
    .finally(() => {
      refreshPromise = null;
    });
  return refreshPromise;
}

/** refreshSession의 결과를 성공 여부로만 돌려준다 */
export async function refreshAccessToken(): Promise<boolean> {
  return (await refreshSession()).kind === 'ok';
}

/** 갱신한 토큰으로 다시 보낸 요청도 401이면 로그인 만료로 끝낸다 */
export function expireSession(): void {
  endSession('expired');
}

/** 로그아웃. API가 실패해도 이 기기에서는 로그아웃한다 */
export async function logout(): Promise<void> {
  clearTimer();
  try {
    await fetch(apiUrl('/api/auth/logout'), { method: 'POST', credentials: 'include' });
  } catch {
    // 서버에 닿지 못해도 메모리의 토큰은 비운다. 갱신 토큰 쿠키는 30일 뒤 만료된다
  }
  endSession('logout');
}

/** 로그인이 끝날 때(로그아웃, 만료) 알림을 받는다. 서버 데이터 비우기, 알림 실시간 연결 끊기, 로그인 화면으로 보내기에 쓴다 */
export function onSessionEnd(listener: (reason: SessionEndReason) => void): () => void {
  endListeners.add(listener);
  return () => endListeners.delete(listener);
}

/** 테스트에서 상태를 처음으로 돌린다 */
export function resetSession(): void {
  accessToken = null;
  startPromise = null;
  refreshPromise = null;
  unavailableStreak = 0;
  clearTimer();
  endListeners.clear();
  useSession.setState({ status: 'unknown', accountId: null, startError: null });
}
