/**
 * 앱(Capacitor) 빌드인지. 값은 vite.config.ts의 define이 빌드할 때 박는다:
 * `vite build --mode app`은 true, 웹 빌드와 개발 서버는 false라 앱 전용 코드가 빠진다.
 * 상수로 접히도록 쓰는 곳에서는 이 이름을 직접 쓴다.
 */
declare global {
  const __NATIVE_APP__: boolean;
}

export {};
