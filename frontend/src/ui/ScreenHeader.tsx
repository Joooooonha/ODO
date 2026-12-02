import { useCanGoBack, useRouter } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import { useEffect, useState } from 'react';
import { IconButton } from './IconButton';
import styles from './ScreenHeader.module.css';

interface ScreenHeaderProps {
  /** 상단 바의 제목. 화면에 큰 제목이 있으면 두지 않는다 */
  title?: string;
  /** 앞 화면이 없을 때(링크로 바로 들어옴) 뒤로가 가는 곳 */
  fallback: string;
}

/**
 * 하위 화면의 상단 바: 왼쪽에 뒤로 아이콘 버튼과 제목. 홈 화면에서 앱처럼 열면 브라우저의 뒤로 버튼이 없어 늘 둔다.
 * DESIGN.md 6번 "상단 바", 02_TeamSpace_spec.md "하위 화면의 뒤로 버튼"
 */
export function ScreenHeader({ title, fallback }: ScreenHeaderProps) {
  const router = useRouter();
  const canGoBack = useCanGoBack();
  const [scrolled, setScrolled] = useState(false);

  // 내용이 밑으로 지나가면 아래에 선을 보인다
  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 0);
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, []);

  function back() {
    if (canGoBack) router.history.back();
    else void router.navigate({ href: fallback, replace: true });
  }

  return (
    <header data-testid="page-header" data-scrolled={scrolled || undefined} className={styles.header}>
      <IconButton label="뒤로" icon={ArrowLeft} onClick={back} />
      {title && <h1 className={styles.title}>{title}</h1>}
    </header>
  );
}
