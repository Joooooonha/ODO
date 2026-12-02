import { useLayoutEffect, useRef, type ReactNode } from 'react';
import styles from './BottomAction.module.css';

/**
 * 화면의 아래 고정 주요 버튼. DESIGN.md 6번 "버튼", "내비게이션", 7번 "휴대폰과 PC 대응"
 * - 휴대폰과 태블릿: 화면 아래에 고정한다. 하단 내비게이션이 있으면 그 위에 둔다.
 * - PC: 고정하지 않고 내용 열 안에 둔다. 그래서 놓는 자리를 화면이 정한다.
 *   흰 바탕 화면(`white`)은 마지막 내용 뒤에, 회색 바탕 화면(`gray`)은 내용 맨 앞에 넣는다.
 * 여러 개(오류 안내, 주요 버튼, 글자 버튼)를 넣으면 위에서 아래로 쌓는다.
 */
export function BottomAction({ screen, children }: { screen: 'white' | 'gray'; children: ReactNode }) {
  const bar = useRef<HTMLDivElement>(null);

  // 고정 영역의 높이를 알려, 마지막 내용과 토스트가 가리지 않게 한다. 안의 내용에 따라 높이가 달라진다
  useLayoutEffect(() => {
    const node = bar.current;
    if (!node || typeof ResizeObserver === 'undefined') return;
    const root = document.documentElement;
    const publish = () => root.style.setProperty('--bottom-action-height', `${node.offsetHeight}px`);
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(node);
    return () => {
      observer.disconnect();
      root.style.removeProperty('--bottom-action-height');
    };
  }, []);

  return (
    <div ref={bar} data-testid="bottom-action" data-bottom-action="" data-screen={screen} className={styles.bar}>
      {children}
    </div>
  );
}
