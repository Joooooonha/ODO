import { create } from 'zustand';

// 로그인 상태. 12_Account_spec.md "로그인 상태 (화면 쪽 규칙)", 설계의 "토큰", "브라우저 저장 위치"
// - 접근 토큰은 이 모듈의 메모리에만 둔다. 화면에는 로그인 여부와 계정 ID만 알린다.
// - 갱신 토큰은 HttpOnly 쿠키(ODO_RT)라 JS가 읽지 않는다. 갱신과 로그아웃 요청에 쿠키를 실어 보낸다.

export type SessionStatus = 'unknown' | 'authenticated' | 'anonymous';
export type SessionEndReason = 'logout' | 'expired';

interface SessionState {
  status: SessionStatus;
  accountId: number | null;
}

/** 화면이 구독하는 로그인 상태 */
export const useSession = create<SessionState>()(() => ({ status: 'unknown', accountId: null }));

/** 만료 몇 초 전에 미리 갱신할지 */
const REFRESH_BEFORE_EXPIRY_SECONDS = 60;
/** 미리 갱신이 연결 문제로 실패하면 다시 시도할 간격 */
const RETRY_AFTER_NETWORK_ERROR_MS = 30_000;

let accessToken: string | null = null;
let startPromise: Promise<boolean> | null = null;
let refreshPromise: Promise<boolean> | null = null;
let refreshTimer: ReturnType<typeof setTimeout> | null = null;
const endListeners = new Set<(reason: SessionEndReason) => void>();

type RefreshResult =
  { kind: 'ok'; accessToken: string; expiresIn: number } | { kind: 'rejected' } | { kind: 'network' };

function apiUrl(path: string): string {
  return new URL(path, window.location.origin).toString();
}

async function requestRefresh(): Promise<RefreshResult> {
  try {
    const response = await fetch(apiUrl('/api/auth/refresh'), { method: 'POST', credentials: 'include' });
    if (!response.ok) return { kind: 'rejected' };
    const body = (await response.json()) as { accessToken: string; expiresIn: number };
    return { kind: 'ok', accessToken: body.accessToken, expiresIn: body.expiresIn };
  } catch {
    return { kind: 'network' };
  }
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
  useSession.setState({ status: 'authenticated', accountId: accountIdOf(token) });
  scheduleRefresh(Math.max(0, expiresIn - REFRESH_BEFORE_EXPIRY_SECONDS) * 1000);
}

function endSession(reason: SessionEndReason) {
  const wasAuthenticated = useSession.getState().status === 'authenticated';
  accessToken = null;
  clearTimer();
  useSession.setState({ status: 'anonymous', accountId: null });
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
    useSession.setState({ status: 'anonymous', accountId: null });
    return false;
  });
  return startPromise;
}

/**
 * 쓰는 도중의 갱신(401을 받았을 때, 만료 전 미리). 동시에 여러 번 불러도 갱신은 한 번만 부른다.
 * 서버가 거절하면 로그인 만료로 끝낸다. 연결 문제면 로그인 상태는 두고 나중에 다시 시도한다.
 */
export function refreshAccessToken(): Promise<boolean> {
  refreshPromise ??= requestRefresh()
    .then((result) => {
      if (result.kind === 'ok') {
        applyToken(result.accessToken, result.expiresIn);
        return true;
      }
      if (result.kind === 'rejected') {
        endSession('expired');
      } else if (useSession.getState().status === 'authenticated') {
        scheduleRefresh(RETRY_AFTER_NETWORK_ERROR_MS);
      }
      return false;
    })
    .finally(() => {
      refreshPromise = null;
    });
  return refreshPromise;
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
  clearTimer();
  endListeners.clear();
  useSession.setState({ status: 'unknown', accountId: null });
}
