import type { ReactNode } from 'react';
import styles from './GroupHeader.module.css';

/** 묶음 머리글(예: "오늘", "필수 2"). DESIGN.md 6번 목록 행의 "묶음 머리글" */
export function GroupHeader({ children, level = 2 }: { children: ReactNode; level?: 2 | 3 | 4 }) {
  const Heading = `h${level}` as const;
  return <Heading className={styles.header}>{children}</Heading>;
}
