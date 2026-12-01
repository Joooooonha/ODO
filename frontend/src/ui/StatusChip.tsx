import type { ReactNode } from 'react';
import styles from './StatusChip.module.css';

export type ChipTone = 'neutral' | 'success' | 'warning' | 'danger';

/** 상태 칩. 상태마다 쓰는 짝은 DESIGN.md 6번 "배지와 점"의 표를 따른다 */
export function StatusChip({ tone = 'neutral', children }: { tone?: ChipTone; children: ReactNode }) {
  return (
    <span className={styles.chip} data-tone={tone}>
      {children}
    </span>
  );
}
