import { useCanGoBack, useRouter } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import { IconButton } from './IconButton';
import styles from './ScreenHeader.module.css';
import { useScrolled } from './useScrolled';

interface ScreenHeaderProps {
  /** 상단 바의 제목. 화면에 큰 제목이 있으면 두지 않는다 */
  title?: string;
  /** 앞 화면이 없을 때(링크로 바로 들어옴) 뒤로가 가는 곳 */
  fallback: string;
  /** 상단 바 오른쪽 끝에 둘 것(예: 공연 상세의 더 보기). 없으면 자리를 두지 않는다 */
  action?: ReactNode;
}

/**
 * 하위 화면의 상단 바: 왼쪽에 뒤로 아이콘 버튼과 제목. 홈 화면에서 앱처럼 열면 브라우저의 뒤로 버튼이 없어 늘 둔다.
 * DESIGN.md 6번 "상단 바", 02_TeamSpace_spec.md "하위 화면의 뒤로 버튼"
 */
export function ScreenHeader({ title, fallback, action }: ScreenHeaderProps) {
  const router = useRouter();
  const canGoBack = useCanGoBack();
  const scrolled = useScrolled();

  function back() {
    if (canGoBack) router.history.back();
    else void router.navigate({ href: fallback, replace: true });
  }

  return (
    <header data-testid="page-header" data-scrolled={scrolled || undefined} className={styles.header}>
      <IconButton label="뒤로" icon={ArrowLeft} onClick={back} />
      {title && <h1 className={styles.title}>{title}</h1>}
      {action && (
        <div data-slot="action" className={styles.action}>
          {action}
        </div>
      )}
    </header>
  );
}
