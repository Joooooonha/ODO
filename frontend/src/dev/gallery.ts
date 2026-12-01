/**
 * 부품 확인 화면(/dev/components)을 넣을지. 값은 vite.config.ts의 define이 빌드할 때 박는다:
 * 개발 서버와 브라우저 테스트 빌드(VITE_COMPONENT_GALLERY=true)는 true, 운영 빌드는 false라 화면 코드가 빠진다.
 * 상수로 접히도록 쓰는 곳(router.tsx)에서는 이 이름을 직접 쓴다.
 */
declare global {
  const __COMPONENT_GALLERY__: boolean;
}

export {};
