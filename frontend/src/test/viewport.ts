import { vi } from 'vitest';

/**
 * jsdom에는 화면 너비가 없다. matchMedia가 (min-width: Npx) 질의에 이 너비로 답하게 한다.
 * 화면 너비로 구조가 바뀌는 부품(더 보기 메뉴: 휴대폰은 시트, PC는 팝오버)의 테스트에서 쓴다.
 */
export function setViewportWidth(width: number): void {
  vi.stubGlobal('matchMedia', (query: string): MediaQueryList => {
    const match = /\(min-width:\s*(\d+)px\)/.exec(query);
    const matches = match ? width >= Number(match[1]) : false;
    return {
      matches,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    };
  });
}
