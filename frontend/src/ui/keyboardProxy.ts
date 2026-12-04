/**
 * iOS 사파리는 사람이 누른 흐름 안에서 focus()를 불러야 화면 키보드를 올린다. 시트의 초기 포커스는 열린 뒤 한 프레임 늦게
 * 가서 이 조건에 닿지 않는다. 그래서 누른 흐름 안에서 숨은 임시 입력칸에 먼저 포커스를 두고, 시트의 입력칸이
 * 포커스를 받으면(키보드는 입력칸 사이를 옮겨도 유지된다) 치운다. 받지 못한 채 시트가 열리지 않으면 1.5초 뒤 치운다.
 * 돌려주는 함수가 치우는 함수다.
 */
export const KEYBOARD_PROXY_ATTRIBUTE = 'data-keyboard-proxy';

export function focusKeyboardProxy(): () => void {
  // 임시 입력칸은 한 번에 하나만 둔다(앞의 것이 남아 있으면 치운다)
  document.querySelectorAll(`[${KEYBOARD_PROXY_ATTRIBUTE}]`).forEach((stale) => stale.remove());
  const input = document.createElement('input');
  input.setAttribute(KEYBOARD_PROXY_ATTRIBUTE, '');
  // 아주 잠깐만 있으므로 화면 읽기 프로그램에는 숨긴다. 16px 글자는 iOS가 포커스할 때 화면을 확대하지 않게 한다
  input.setAttribute('aria-hidden', 'true');
  input.tabIndex = -1;
  input.style.cssText =
    'position:fixed;top:0;left:0;width:1px;height:1px;padding:0;border:0;opacity:0;font-size:16px;pointer-events:none;';
  document.body.append(input);
  input.focus({ preventScroll: true });
  let released = false;
  const timer = window.setTimeout(release, 1500);
  function release() {
    if (released) return;
    released = true;
    window.clearTimeout(timer);
    input.remove();
  }
  return release;
}
