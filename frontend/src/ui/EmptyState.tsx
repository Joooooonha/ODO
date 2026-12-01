import { Button } from './Button';
import styles from './states.module.css';

interface EmptyStateProps {
  title: string;
  description?: string;
  /** 그 사람이 할 수 있는 행동이 있을 때만 버튼 하나 */
  action?: { label: string; onClick: () => void };
}

/** 빈 상태: 왼쪽 정렬, 큰 그림 없이 글자만. DESIGN.md 9번 "빈 상태" */
export function EmptyState({ title, description, action }: EmptyStateProps) {
  return (
    <section className={styles.state}>
      <h2 className={styles.title}>{title}</h2>
      {description && <p className={styles.description}>{description}</p>}
      {action && (
        <div className={styles.action}>
          <Button variant="secondary" onClick={action.onClick}>
            {action.label}
          </Button>
        </div>
      )}
    </section>
  );
}
