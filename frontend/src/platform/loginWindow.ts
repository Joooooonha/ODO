// 로그인 창을 띄우고 앱으로 돌아온 주소를 받는다. 15_MobileApp_spec.md "로그인 창과 앱으로 돌아오기"
// iOS와 Android의 차이는 이 파일 안에 둔다. 앱에서만 동작하고, 웹 빌드에서는 내용이 빠진다.

/** 직접 만든 iOS 플러그인(ios/App/App/LoginWindowPlugin.swift) */
interface LoginWindowPlugin {
  /** 사용자가 창을 닫으면 url 없이 끝난다 */
  open(options: { url: string; callbackScheme: string }): Promise<{ url?: string }>;
}

const CALLBACK_SCHEME = 'site.odostudio.app';

// 같은 이름을 두 번 등록하지 않게 한 번만 만든다
let iosLoginWindow: LoginWindowPlugin | undefined;

/**
 * 로그인 창을 띄운다. iOS는 창이 돌아온 주소를 직접 받아 돌려준다(닫으면 null).
 * Android는 띄우기만 하고 null이다. 주소는 listenReturnUrl로 온다.
 */
export async function openLoginWindow(url: string): Promise<string | null> {
  if (__NATIVE_APP__) {
    const { Capacitor, registerPlugin } = await import('@capacitor/core');
    if (Capacitor.getPlatform() === 'ios') {
      iosLoginWindow ??= registerPlugin<LoginWindowPlugin>('LoginWindow');
      const result = await iosLoginWindow.open({ url, callbackScheme: CALLBACK_SCHEME });
      return result.url ?? null;
    }
    const { Browser } = await import('@capacitor/browser');
    await Browser.open({ url });
  }
  return null;
}

/** Android의 창은 돌아온 뒤에 직접 닫는다. iOS의 창은 스스로 닫힌다 */
export async function closeLoginWindow(): Promise<void> {
  if (__NATIVE_APP__) {
    const { Capacitor } = await import('@capacitor/core');
    if (Capacitor.getPlatform() !== 'android') return;
    const { Browser } = await import('@capacitor/browser');
    // 이미 닫혔을 수 있고, 닫지 못해도 로그인은 이어 간다
    await Browser.close().catch(() => {});
  }
}

/**
 * Android에서 앱을 켠 주소(없으면 null). 앱이 이 주소로 새로 켜졌을 때만 있다.
 * 종료된 앱을 되살릴 때도 처음 켠 주소를 그대로 주므로, 이미 처리한 옛 주소일 수 있다.
 */
export async function readLaunchUrl(): Promise<string | null> {
  if (__NATIVE_APP__) {
    const { Capacitor } = await import('@capacitor/core');
    if (Capacitor.getPlatform() !== 'android') return null;
    const { App } = await import('@capacitor/app');
    return (await App.getLaunchUrl())?.url ?? null;
  }
  return null;
}

/**
 * Android에서 돌아온 주소를 받게 등록한다. 로그인 창이 떠 있는 동안 종료된 앱이 되살아날 때도 여기로 온다.
 * 앱을 켠 주소도 등록하자마자 한 번 온다.
 */
export async function listenReturnUrl(listener: (url: string) => void): Promise<void> {
  if (__NATIVE_APP__) {
    const { Capacitor } = await import('@capacitor/core');
    if (Capacitor.getPlatform() !== 'android') return;
    const { App } = await import('@capacitor/app');
    await App.addListener('appUrlOpen', ({ url }) => listener(url));
  }
}
