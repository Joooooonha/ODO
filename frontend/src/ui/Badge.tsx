import styles from './Badge.module.css';

/** 새 알림 점(8px). 화면 읽기 프로그램에는 "새 알림 있음"을 읽어 준다. DESIGN.md 6번 "새 알림 점" */
export function NewDot({ className }: { className?: string }) {
  return (
    <>
      <span data-testid="new-dot" aria-hidden="true" className={[styles.dot, className].filter(Boolean).join(' ')} />
      <span className="sr-only">새 알림 있음</span>
    </>
  );
}

/** 숫자 배지. 100 이상은 99+, 0이면 그리지 않는다. DESIGN.md 6번 "배지와 점" */
export function CountBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span data-testid="count-badge" className={styles.count}>
      {count >= 100 ? '99+' : count}
    </span>
  );
}
