import { useLayoutEffect, useRef } from 'react';
import { KEYBOARD_PROXY_ATTRIBUTE } from './keyboardProxy';

// 층(시트, 대화상자)을 닫으면 포커스를 연 요소로 돌려놓는다(DESIGN.md 11번 "키보드 포커스").
// iOS 사파리는 버튼을 눌러도 그 버튼에 포커스를 주지 않아, 층을 열기 전에 포커스가 있던 곳만으로는 연 요소를 알 수 없다.
// 그래서 마지막으로 누른 요소를 기억해 두고, 포커스가 화면 어디에도 없으면 그 요소를 연 요소로 본다.

let lastPressed: HTMLElement | null = null;

if (typeof document !== 'undefined') {
  document.addEventListener(
    'click',
    (event) => {
      const target =
        event.target instanceof Element ? event.target.closest<HTMLElement>('button, a, [tabindex]') : null;
      lastPressed = target;
    },
    true,
  );
}

/** 층이 열릴 때의 연 요소. 층 부품의 finalFocus에 넘긴다 */
export function useOpener(open: boolean) {
  const opener = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (!open) return;
    const active = document.activeElement;
    // 키보드를 올리려고 잠깐 두는 임시 입력칸(keyboardProxy)은 연 요소가 아니다
    const real =
      active instanceof HTMLElement && active !== document.body && !active.hasAttribute(KEYBOARD_PROXY_ATTRIBUTE);
    opener.current = real ? active : lastPressed;
  }, [open]);
  return opener;
}
