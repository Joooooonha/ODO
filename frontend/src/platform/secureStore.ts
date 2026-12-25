// 앱의 보안 저장소(iOS Keychain, Android Keystore). 15_MobileApp_spec.md "앱의 토큰 보관"
// 저장 플러그인은 이 파일에서만 부른다. 앱에서만 동작하고, 웹 빌드에서는 내용이 빠진다.

/** 로그인을 시작할 때 둔 값. verifier, 로그인 뒤 돌아갈 화면, 앱을 켠 주소(Android에서만, 없을 수 있다) */
export type PendingLogin = { verifier: string; next: string; launchUrl?: string };

/** iOS에서 설치 뒤 한 번 열었다는 표시. Keychain과 달리 앱을 지우면 함께 지워진다 */
const INSTALLED_MARK = 'odo.app.installed';

type Key = 'refreshToken' | 'pendingLogin';

async function read(key: Key): Promise<unknown> {
  if (__NATIVE_APP__) {
    const { SecureStorage } = await import('@aparajita/capacitor-secure-storage');
    return SecureStorage.get(key, false);
  }
  return null;
}

async function write(key: Key, value: string | PendingLogin): Promise<void> {
  if (__NATIVE_APP__) {
    const { SecureStorage, KeychainAccess } = await import('@aparajita/capacitor-secure-storage');
    // iCloud로 동기화하지 않고, 다른 기기로 옮겨지지 않게 저장할 때마다 준다
    await SecureStorage.set(key, value, false, false, KeychainAccess.afterFirstUnlockThisDeviceOnly);
  }
}

async function remove(key: Key): Promise<void> {
  if (__NATIVE_APP__) {
    const { SecureStorage } = await import('@aparajita/capacitor-secure-storage');
    await SecureStorage.remove(key);
  }
}

export async function readRefreshToken(): Promise<string | null> {
  const value = await read('refreshToken');
  return typeof value === 'string' && value !== '' ? value : null;
}

export const writeRefreshToken = (token: string) => write('refreshToken', token);
export const removeRefreshToken = () => remove('refreshToken');

export async function readPendingLogin(): Promise<PendingLogin | null> {
  const value = (await read('pendingLogin')) as Partial<PendingLogin> | null;
  return typeof value?.verifier === 'string' && typeof value.next === 'string'
    ? { verifier: value.verifier, next: value.next, launchUrl: value.launchUrl }
    : null;
}

export const writePendingLogin = (pending: PendingLogin) => write('pendingLogin', pending);
export const removePendingLogin = () => remove('pendingLogin');

/** iOS의 Keychain은 앱을 지워도 남을 수 있어, 새로 설치한 뒤 처음 열 때 남은 값을 지운다 */
export async function clearAfterReinstall(): Promise<void> {
  if (__NATIVE_APP__) {
    const { Capacitor } = await import('@capacitor/core');
    if (Capacitor.getPlatform() === 'ios' && localStorage.getItem(INSTALLED_MARK) === null) {
      await removeRefreshToken();
      await removePendingLogin();
    }
    // 지우기에 실패하면 여기까지 오지 않아, 다음에 열 때 다시 지운다
    localStorage.setItem(INSTALLED_MARK, '1');
  }
}
