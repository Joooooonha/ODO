import { useSyncExternalStore } from 'react';

/** PC 너비(DESIGN.md 7번 --bp-desktop). CSS 변수는 미디어 쿼리에 쓸 수 없어 값을 같이 둔다 */
export const DESKTOP_QUERY = '(min-width: 1024px)';

/**
 * 미디어 쿼리가 맞는지. 화면 너비로 구조 자체가 바뀌는 곳(더 보기 메뉴)에만 쓰고,
 * 모양만 바뀌는 곳은 CSS 미디어 쿼리로 한다. matchMedia가 없으면(테스트 환경) 휴대폰으로 본다.
 */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      if (typeof window.matchMedia !== 'function') return () => {};
      const list = window.matchMedia(query);
      list.addEventListener('change', onChange);
      return () => list.removeEventListener('change', onChange);
    },
    () => (typeof window.matchMedia === 'function' ? window.matchMedia(query).matches : false),
    () => false,
  );
}
