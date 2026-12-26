import { vi } from 'vitest';

// 앱에서만 쓰는 네이티브 플러그인의 가짜(15_MobileApp_spec.md "로그인 창과 앱으로 돌아오기", "앱의 토큰 보관").
// 테스트 파일의 vi.mock 팩토리가 `await import('../test/nativePlugins')`로 이 파일의 *Module()을 쓴다.

export type Platform = 'android' | 'ios';
/** iOS 로그인 창의 결과. wait는 사용자가 창을 보고 있는 상태다 */
export type LoginWindowResult = { kind: 'url'; url: string } | { kind: 'cancel' | 'error' | 'wait' };

type Listener = (event?: unknown) => void;
type Bar = 'StatusBar' | 'NavigationBar';
/** style: LIGHT는 어두운 글자, DARK는 밝은 글자. bar가 없으면 두 곳 모두 */
type BarStyleOptions = { style: string; bar?: Bar };

function initial(platform: Platform) {
  return {
    platform,
    /** 보안 저장소의 내용 */
    store: new Map<string, unknown>(),
    /** 보안 저장소에 저장하려 한 기록 */
    sets: [] as { key: string; data: unknown; convertDate: unknown; sync: unknown; access: unknown }[],
    /** Browser.open 기록. pendingLogin은 창을 연 순간 저장돼 있던 값이다 */
    opened: [] as { url: string; pendingLogin: unknown }[],
    closeCount: 0,
    /** App.minimizeApp, App.exitApp을 부른 순서 */
    closedBy: [] as ('minimizeApp' | 'exitApp')[],
    /** SystemBars.setStyle 기록 */
    barStyles: [] as BarStyleOptions[],
    loginWindowCalls: [] as { url: string; callbackScheme: string }[],
    loginWindowResult: { kind: 'wait' } as LoginWindowResult,
    launchUrl: null as string | null,
    /** 앱의 빌드 번호(App.getInfo) */
    build: '1',
    fail: { get: false, set: [] as string[], remove: false, open: false, close: false, info: false },
    holds: new Map<string, Promise<void>>(),
    listeners: new Map<string, Set<Listener>>(),
  };
}

export let native = initial('android');

export function resetNative(platform: Platform = 'android') {
  native = initial(platform);
}

/** 이 키의 저장을 돌려주는 함수를 부를 때까지 멈춘다 */
export function holdSet(key: string) {
  let release!: () => void;
  native.holds.set(key, new Promise<void>((resolve) => (release = resolve)));
  return release;
}

export const listening = (event: string) => (native.listeners.get(event)?.size ?? 0) > 0;

const emit = (event: string, payload?: unknown) => native.listeners.get(event)?.forEach((listen) => listen(payload));

export const emitAppUrl = (url: string) => emit('appUrlOpen', { url });
export const emitBrowserFinished = () => emit('browserFinished');
/** Android의 뒤로 가기. canGoBack은 그때의 라우터 상태를 넘긴다 */
export const emitBackButton = (canGoBack: boolean) => emit('backButton', { canGoBack });
/** 다른 앱이나 홈 화면에서 앱으로 돌아왔다 */
export const emitResume = () => emit('resume');

/** 그 막대에 마지막으로 정한 글자색 */
export const barStyle = (bar: Bar) => native.barStyles.findLast((entry) => !entry.bar || entry.bar === bar)?.style;

async function addListener(event: string, listener: Listener) {
  const listeners = native.listeners.get(event) ?? new Set<Listener>();
  native.listeners.set(event, listeners.add(listener));
  // Android는 등록하자마자 앱을 켠 주소를 한 번 준다
  if (event === 'appUrlOpen' && native.launchUrl !== null) listener({ url: native.launchUrl });
  return { remove: async () => void listeners.delete(listener) };
}

export function secureStorageModule() {
  return {
    KeychainAccess: { afterFirstUnlockThisDeviceOnly: 3 },
    SecureStorage: {
      get: vi.fn(async (key: string) => {
        if (native.fail.get) throw new Error('secure storage read failed');
        return structuredClone(native.store.get(key) ?? null);
      }),
      set: vi.fn(async (key: string, data: unknown, convertDate?: unknown, sync?: unknown, access?: unknown) => {
        native.sets.push({ key, data: structuredClone(data), convertDate, sync, access });
        await native.holds.get(key);
        if (native.fail.set.includes(key)) throw new Error('secure storage write failed');
        native.store.set(key, structuredClone(data));
      }),
      remove: vi.fn(async (key: string) => {
        if (native.fail.remove) throw new Error('secure storage remove failed');
        return native.store.delete(key);
      }),
    },
  };
}

export function browserModule() {
  return {
    Browser: {
      open: vi.fn(async ({ url }: { url: string }) => {
        if (native.fail.open) throw new Error('browser open failed');
        native.opened.push({ url, pendingLogin: structuredClone(native.store.get('pendingLogin')) });
      }),
      close: vi.fn(async () => {
        native.closeCount += 1;
        if (native.fail.close) throw new Error('browser close failed');
      }),
      addListener,
    },
  };
}

export function appModule() {
  return {
    App: {
      addListener,
      getLaunchUrl: vi.fn(async () => (native.launchUrl === null ? undefined : { url: native.launchUrl })),
      getInfo: vi.fn(async () => {
        if (native.fail.info) throw new Error('app info failed');
        return { id: 'site.odostudio.app', name: 'ODO', version: '1.0', build: native.build };
      }),
      minimizeApp: vi.fn(async () => void native.closedBy.push('minimizeApp')),
      exitApp: vi.fn(async () => void native.closedBy.push('exitApp')),
    },
  };
}

const loginWindow = {
  open: async (options: { url: string; callbackScheme: string }) => {
    native.loginWindowCalls.push(options);
    const result = native.loginWindowResult;
    if (result.kind === 'url') return { url: result.url };
    if (result.kind === 'cancel') return {};
    if (result.kind === 'error') throw new Error('login window failed');
    return new Promise<never>(() => {});
  },
};

export function coreModule(actual: typeof import('@capacitor/core')) {
  return {
    ...actual,
    Capacitor: { ...actual.Capacitor, getPlatform: () => native.platform, isNativePlatform: () => true },
    registerPlugin: (...args: Parameters<typeof actual.registerPlugin>) =>
      args[0] === 'LoginWindow' ? loginWindow : actual.registerPlugin(...args),
    SystemBars: { setStyle: async (options: BarStyleOptions) => void native.barStyles.push(options) },
  };
}
