import styles from './Spinner.module.css';

/** 작은 스피너. 버튼 안(요청 중)과 목록 끝(더 불러오기)에 쓴다. 화면 읽기 프로그램에는 감춘다(버튼의 aria-busy가 알린다) */
export function Spinner({ size = 16 }: { size?: 16 | 20 }) {
  return <span data-testid="spinner" aria-hidden="true" className={styles.spinner} data-size={size} />;
}
