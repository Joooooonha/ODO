import styles from './performance.module.css';

/** 공연 상세의 탭 안 내용 자리. 곡과 명단은 다음 PR, 영상은 연습 영상 화면에서 채운다 */
export function TabPlaceholder({ id, text }: { id: string; text: string }) {
  return (
    <section data-testid={`screen-${id}`} className={styles.tabBody}>
      <p>{text}</p>
    </section>
  );
}
