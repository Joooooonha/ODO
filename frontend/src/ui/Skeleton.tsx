import type { CSSProperties, ReactNode } from 'react';
import styles from './Skeleton.module.css';

/**
 * 뼈대 화면의 조각. 화면마다 실제 배치와 같은 모양으로 조각을 늘어놓는다.
 * 보일지는 useDelayedVisible로 정한다. DESIGN.md 9번 "로딩"
 */
export function SkeletonBlock({ width = '100%', height = 16 }: { width?: CSSProperties['width']; height?: number }) {
  return <span aria-hidden="true" className={styles.block} style={{ width, height }} />;
}

/** 뼈대 화면을 감싼다. 화면 읽기 프로그램에는 "불러오는 중"으로 읽힌다 */
export function Skeleton({ children }: { children: ReactNode }) {
  return (
    <div role="status" aria-busy="true" className={styles.skeleton}>
      <span className="sr-only">불러오는 중</span>
      {children}
    </div>
  );
}
