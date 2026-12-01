import { useEffect, useRef, useState } from 'react';

/** 이만큼 안에 끝나면 뼈대 화면을 보이지 않는다 */
const SHOW_AFTER_MS = 300;
/** 한번 보이면 최소 이만큼 보여 깜빡이지 않게 한다 */
const MIN_VISIBLE_MS = 500;

/**
 * 처음 불러오는 동안 뼈대 화면을 보일지. DESIGN.md 9번 "로딩":
 * 300ms 안에 끝나면 아무것도 보이지 않고, 넘으면 보이며, 한번 보이면 최소 500ms 동안 보인다.
 */
export function useDelayedVisible(loading: boolean): boolean {
  const [visible, setVisible] = useState(false);
  const shownAt = useRef<number | null>(null);

  useEffect(() => {
    if (loading) {
      if (visible) return;
      const timer = setTimeout(() => {
        shownAt.current = Date.now();
        setVisible(true);
      }, SHOW_AFTER_MS);
      return () => clearTimeout(timer);
    }
    if (!visible) return;
    const left = MIN_VISIBLE_MS - (Date.now() - (shownAt.current ?? 0));
    const timer = setTimeout(
      () => {
        shownAt.current = null;
        setVisible(false);
      },
      Math.max(0, left),
    );
    return () => clearTimeout(timer);
  }, [loading, visible]);

  return visible;
}
