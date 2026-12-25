import { create } from 'zustand';
import { closeLoginWindow, listenReturnUrl, openLoginWindow, readLaunchUrl } from '../platform/loginWindow';
import {
  readPendingLogin,
  removePendingLogin,
  writePendingLogin,
  writeRefreshToken,
  type PendingLogin,
} from '../platform/secureStore';
import { serverUrl } from '../platform/serverUrl';
import { exchangeCode } from './appAuth';
import { loginHref, sanitizeRedirect } from './redirect';
import { setAppLoginHooks, signInApp } from './session';

// 앱의 카카오 로그인. 15_MobileApp_spec.md "로그인 흐름", "로그인 창과 앱으로 돌아오기"
// 시스템 브라우저에서 로그인하고 돌아온 일회용 코드를, 앱에만 둔 verifier와 함께 토큰으로 바꾼다.

export const LOGIN_FAILED_MESSAGE = '로그인하지 못했어요. 다시 시도해 주세요';

/** ActionError에 그대로 넘긴다 */
export type LoginFailure = { message: string } | { error: unknown };

interface AppLoginState {
  /** 토큰을 받는 중 */
  exchanging: boolean;
  failure: LoginFailure | null;
}

// 웹 빌드에서는 쓰지 않으므로 저장소가 빠지도록 PURE로 감싼다
export const useAppLogin = /* @__PURE__ */ (() =>
  create<AppLoginState>()(() => ({ exchanging: false, failure: null })))();

/** 창을 띄우기 전의 준비 중. 연달아 눌러 저장한 verifier와 연 주소가 어긋나지 않게 한다 */
let preparing = false;
let handling = false;
let listening = false;
/** 앱을 켠 주소(Android). 로그인을 시작할 때 함께 저장한다 */
let launchUrl: string | null = null;
/** 지금 로그인을 시작하기 전에 온 주소. Android가 앱을 되살리며 다시 주므로 무시한다 */
let staleUrl: string | null = null;
/** 앱을 켠 주소를 처리한 뒤 가야 할 화면. 라우터가 첫 화면을 정할 때 가져간다 */
let launchArrival: string | null = null;
let arrive: ((href: string) => void) | null = null;

function base64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

async function challengeOf(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return base64Url(new Uint8Array(digest));
}

/** 로그인 결과가 담긴 주소면 코드(카카오 로그인에 실패했으면 null)를, 아니면 undefined를 돌려준다 */
function loginResultOf(returnUrl: string): { code: string | null } | undefined {
  if (!returnUrl.startsWith('site.odostudio.app://login?')) return undefined;
  const params = new URLSearchParams(returnUrl.slice(returnUrl.indexOf('?') + 1));
  const code = params.get('code');
  return code || params.has('error') ? { code: code || null } : undefined;
}

/** 코드를 토큰으로 바꿔 로그인한다. 실패하면 그 안내를 돌려준다 */
async function completeLogin(
  code: string | null,
  pending: PendingLogin,
): Promise<LoginFailure | { newAccount: boolean }> {
  // 지우지 못해도 다음에 로그인을 시작할 때 덮어쓴다
  const finish = () => removePendingLogin().catch(() => {});

  if (code === null) {
    await finish();
    return { message: LOGIN_FAILED_MESSAGE };
  }
  const result = await exchangeCode(code, pending.verifier);
  if (result.kind === 'rejected') {
    await finish();
    return { message: LOGIN_FAILED_MESSAGE };
  }
  // 연결 실패와 5xx는 끝난 것으로 보지 않아 verifier를 남긴다
  if (result.kind === 'unavailable') return { error: result.error };

  const { accessToken, expiresIn, refreshToken, newAccount } = result.body;
  try {
    await writeRefreshToken(refreshToken);
  } catch (error) {
    // 저장하지 못한 토큰으로는 로그인하지 않는다
    return { error };
  }
  await finish();
  signInApp(accessToken, expiresIn);
  return { newAccount };
}

/** 돌아온 주소를 처리하고, 가야 할 화면을 돌려준다. 처리할 주소가 아니면 null */
async function handleReturnUrl(returnUrl: string): Promise<string | null> {
  const result = loginResultOf(returnUrl);
  // 같은 주소가 두 경로로 함께 올 수 있다. 코드는 한 번만 쓸 수 있다
  if (!result || handling || returnUrl === staleUrl) return null;
  handling = true;
  try {
    // 로그인을 시작하지 않았으면 받지 않는다. 읽지 못해도 시작한 로그인이 없는 것과 같다
    const pending = await readPendingLogin().catch(() => null);
    if (!pending) return null;

    useAppLogin.setState({ exchanging: true, failure: null });
    void closeLoginWindow();
    const outcome = await completeLogin(result.code, pending);
    const next = sanitizeRedirect(pending.next);
    if ('newAccount' in outcome) {
      return outcome.newAccount ? `/welcome?next=${encodeURIComponent(next)}` : next;
    }
    useAppLogin.setState({ failure: outcome });
    return loginHref({ next });
  } finally {
    handling = false;
    useAppLogin.setState({ exchanging: false });
  }
}

async function handleWhileRunning(returnUrl: string) {
  const href = await handleReturnUrl(returnUrl);
  if (href !== null) arrive?.(href);
}

/** 로그인 창을 띄운다. next는 로그인 뒤 돌아갈 화면 */
export async function startAppLogin(next: string): Promise<void> {
  if (preparing) return;
  preparing = true;
  useAppLogin.setState({ failure: null });
  try {
    let url: string;
    try {
      const verifier = base64Url(crypto.getRandomValues(new Uint8Array(32)));
      const challenge = await challengeOf(verifier);
      // 창이 떠 있는 동안 앱이 종료될 수 있어 먼저 저장한다
      await writePendingLogin({ verifier, next, ...(launchUrl !== null && { launchUrl }) });
      url = serverUrl(`/oauth2/authorization/kakao?client=app&challenge=${challenge}`);
    } finally {
      preparing = false;
    }
    const returnUrl = await openLoginWindow(url);
    if (returnUrl !== null) await handleWhileRunning(returnUrl);
  } catch (error) {
    useAppLogin.setState({ failure: { error } });
  }
}

/** 앱을 열 때: 돌아온 주소를 받게 등록하고, 로그인 결과로 앱이 켜졌으면 마저 처리한다 */
async function receiveReturnUrls(): Promise<void> {
  if (listening) return;
  listening = true;
  try {
    launchUrl = await readLaunchUrl();
    // 주소를 받기 시작하기 전에 정해야 옛 주소를 거를 수 있다
    if (launchUrl !== null) {
      const pending = await readPendingLogin().catch(() => null);
      if (pending?.launchUrl === launchUrl) staleUrl = launchUrl;
    }
    await listenReturnUrl((url) => void handleWhileRunning(url));
    if (launchUrl !== null) launchArrival = await handleReturnUrl(launchUrl);
  } catch {
    // 주소를 받지 못해도 저장한 토큰의 로그인은 이어 간다
  }
}

function resetAppLogin() {
  preparing = false;
  handling = false;
  listening = false;
  launchUrl = null;
  staleUrl = null;
  launchArrival = null;
  arrive = null;
  useAppLogin.setState({ exchanging: false, failure: null });
}

/** 라우터를 만들 때 한 번 부른다. startSession보다 먼저여야 한다 */
export function connectAppLogin(onArrive: (href: string) => void): void {
  arrive = onArrive;
  setAppLoginHooks({ start: receiveReturnUrls, reset: resetAppLogin });
}

export function takeLaunchArrival(): string | null {
  const href = launchArrival;
  launchArrival = null;
  return href;
}
