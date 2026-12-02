import styles from './performance.module.css';

/** 공연 이름 타일: 공연 목록 묶음의 맨 앞. 첫 글자만 보이고 화면 읽기 프로그램에는 읽히지 않는다. DESIGN.md 6번 "아바타" */
export function PerformanceTile({ name }: { name: string }) {
  return (
    <span data-testid="performance-tile" aria-hidden="true" className={styles.tile}>
      {name.trim().charAt(0).toUpperCase()}
    </span>
  );
}
