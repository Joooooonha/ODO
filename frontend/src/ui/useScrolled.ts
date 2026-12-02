import { useEffect, useState } from 'react';

/** 화면이 위로 스크롤되어 내용이 상단 바 밑으로 지나가는지. 상단 바 아래의 선을 보일 때 쓴다 */
export function useScrolled(): boolean {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 0);
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, []);
  return scrolled;
}
