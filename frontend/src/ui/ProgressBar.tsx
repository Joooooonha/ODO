import styles from './ProgressBar.module.css';

/** 진행 막대(업로드 진행률). 글자색으로 칠하고 로즈 레드는 쓰지 않는다. DESIGN.md 6번 "업로드 중 표시" */
export function ProgressBar({ value, label }: { value: number; label: string }) {
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value}
      className={styles.track}
    >
      <span className={styles.fill} style={{ width: `${value}%` }} />
    </div>
  );
}
