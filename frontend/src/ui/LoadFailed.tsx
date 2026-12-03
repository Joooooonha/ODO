import { useState } from 'react';
import { errorMessage } from '../api/errorMessage';
import { Button } from './Button';
import styles from './states.module.css';

interface LoadFailedProps {
  error: unknown;
  /** 다시 불러오기. 끝날 때까지 버튼에 스피너를 붙인다 */
  onRetry: () => unknown;
  /** 제목 단계. 화면 전체를 대신할 때는 1, 묶음 안에서는 3 */
  level?: 1 | 2 | 3;
  /** 묶음 안에서 쓰는 작은 형태(위아래 여백을 줄인다) */
  compact?: boolean;
  /** 제목. 기본은 "불러오지 못했어요". 무엇을 못 불러왔는지 알릴 때 쓴다 */
  title?: string;
}

/** 화면을 불러오지 못함: 내용 자리에 "불러오지 못했어요", 원인 한 줄, "다시 불러오기". DESIGN.md 9번 "오류" */
export function LoadFailed({
  error,
  onRetry,
  level = 2,
  compact = false,
  title = '불러오지 못했어요',
}: LoadFailedProps) {
  const Heading = `h${level}` as const;
  const [retrying, setRetrying] = useState(false);

  async function retry() {
    setRetrying(true);
    try {
      await onRetry();
    } finally {
      setRetrying(false);
    }
  }

  return (
    <section className={styles.state} data-compact={compact || undefined}>
      <Heading className={styles.title}>{title}</Heading>
      <p className={styles.description}>{errorMessage(error)}</p>
      <div className={styles.action}>
        <Button variant="secondary" pending={retrying} onClick={() => void retry()}>
          다시 불러오기
        </Button>
      </div>
    </section>
  );
}
