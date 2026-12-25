import { create } from 'zustand';
import { ApiError, apiErrorOf } from '../api/apiError';
import { clearAfterReinstall, readRefreshToken, removeRefreshToken, writeRefreshToken } from '../platform/secureStore';
import { serverUrl } from '../platform/serverUrl';
import { requestAppTokens, revokeAppToken } from './appAuth';

// 로그인 상태. 12_Account_spec.md "로그인 상태 (화면 쪽 규칙)", 설계의 "토큰", "브라우저 저장 위치"
// - 접근 토큰은 이 모듈의 메모리에만 둔다. 화면에는 로그인 여부와 계정 ID만 알린다.
// - 갱신 토큰은 HttpOnly 쿠키(ODO_RT)라 JS가 읽지 않는다. 갱신과 로그아웃 요청에 쿠키를 실어 보낸다.
// - 갱신에서 로그인 만료로 보는 것은 401(REFRESH_FAILED)뿐이다. 5xx와 연결 실패는 로그인 상태를 둔다(PR 22 리뷰).
//   연결 실패는 서버가 토큰을 바꾼 뒤 응답만 유실됐을 수 있어, 첫 재시도를 서버의 유예 10초 안에 한다.
// - 앱(15_MobileApp_spec.md "앱의 토큰 보관")은 쿠키 대신 보안 저장소의 갱신 토큰을 본문으로 보낸다.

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
/** 앱에서 로그인이 끝날 때마다 올린다. 그 전에 보낸 갱신의 응답은 버린다 */
let sessionEpoch = 0;

/** 앱 로그인(appLogin.ts)이 등록한다. 서로 import하지 않게 등록받는다 */
interface AppLoginHooks {
  start: () => Promise<void>;
  reset: () => void;
}
let appLoginHooks: AppLoginHooks | null = null;

export function setAppLoginHooks(hooks: AppLoginHooks): void {
  appLoginHooks = hooks;
}

async function requestAppRefresh(): Promise<RefreshResult> {
  const epoch = sessionEpoch;
  // 저장소 오류는 연결 문제가 아니라 공통 문구가 나오게 kind를 http로 둔다
  const storageFailed: RefreshResult = {
    kind: 'unavailable',
    error: new ApiError({ kind: 'http', status: null, code: null }),
  };
  let token: string | null;
  try {
    token = await readRefreshToken();
  } catch {
    // 앱을 열 때는 지우지 않고 로그인 화면을 보여 준다. 계속 읽지 못하는 기기가 다시 로그인할 수 있어야 한다.
    // 쓰는 도중에는 로그인을 끊지 않는다
    return useSession.getState().status === 'authenticated' ? storageFailed : { kind: 'rejected' };
  }
  if (token === null) return { kind: 'rejected' };

  const result = await requestAppTokens(token);
  if (epoch !== sessionEpoch) return { kind: 'rejected' };
  if (result.kind === 'rejected') {
    // 지우지 못해도 다음 갱신에서 다시 거절되고, 다시 로그인하면 덮어쓴다
    await removeRefreshToken().catch(() => {});
    return result;
  }
  if (result.kind === 'unavailable') return result;
  const { expiresIn, refreshToken } = result.body;
  if (refreshToken !== null) {
    try {
      await writeRefreshToken(refreshToken);
    } catch {
      return storageFailed;
    }
  }
  return epoch === sessionEpoch
    ? { kind: 'ok', accessToken: result.body.accessToken, expiresIn }
    : { kind: 'rejected' };
}

async function requestRefresh(): Promise<RefreshResult> {
  if (__NATIVE_APP__) return requestAppRefresh();
  let response: Response;
  try {
    response = await fetch(serverUrl('/api/auth/refresh'), { method: 'POST', credentials: 'include' });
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
  if (__NATIVE_APP__) {
    sessionEpoch += 1;
    // 지우지 못해도 화면의 로그인은 끝낸다
    void removeRefreshToken().catch(() => {});
  }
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

/** 앱 로그인에서 받은 토큰으로 로그인한다. 갱신 토큰은 부르는 쪽이 먼저 저장한다 */
export function signInApp(token: string, expiresIn: number): void {
  applyToken(token, expiresIn);
}

function openSession(): Promise<boolean> {
  return requestRefresh().then((result) => {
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
}

/** 앱(Capacitor)을 열 때: 새 설치의 남은 값을 지우고, 돌아온 로그인을 마저 처리한 뒤에 갱신한다 */
async function openAppSession(): Promise<boolean> {
  try {
    await clearAfterReinstall();
  } catch {
    // 이전 설치의 토큰이 남았을 수 있어 쓰지 않는다
    useSession.setState({ status: 'anonymous', accountId: null, startError: null });
    return false;
  }
  await appLoginHooks?.start();
  if (useSession.getState().status === 'authenticated') return true;
  return openSession();
}

/** 앱을 열 때 한 번 갱신을 부른다. 여러 번 불러도 처음 결과를 돌려준다 */
export function startSession(): Promise<boolean> {
  startPromise ??= __NATIVE_APP__ ? openAppSession() : openSession();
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
  const epoch = sessionEpoch;
  refreshPromise ??= requestRefresh()
    .then((result) => {
      // 기다리는 동안 로그인이 끝났으면 결과를 적용하지 않는다(앱)
      if (epoch !== sessionEpoch) return result;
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
  if (__NATIVE_APP__) {
    await logoutApp();
  } else {
    try {
      await fetch(serverUrl('/api/auth/logout'), { method: 'POST', credentials: 'include' });
    } catch {
      // 서버에 닿지 못해도 메모리의 토큰은 비운다. 갱신 토큰 쿠키는 30일 뒤 만료된다
    }
  }
  endSession('logout');
}

/** 서버의 응답을 기다리지 않고 저장한 토큰부터 지운다 */
async function logoutApp(): Promise<void> {
  sessionEpoch += 1;
  // 읽지 못하면 서버에는 알리지 못하고 이 기기에서만 로그아웃한다
  const token = await readRefreshToken().catch(() => null);
  // 지우지 못해도 서버의 토큰은 아래에서 폐기한다
  await removeRefreshToken().catch(() => {});
  if (token !== null) await revokeAppToken(token);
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
  appLoginHooks?.reset();
}
