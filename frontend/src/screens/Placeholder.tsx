import styles from './Placeholder.module.css';

interface PlaceholderProps {
  id: string;
  title: string;
}

/** 아직 만들지 않은 화면. 기능 PR에서 실제 화면으로 바꾼다 */
export function Placeholder({ id, title }: PlaceholderProps) {
  return (
    <section data-testid={`screen-${id}`} className={styles.screen}>
      <h1 className={styles.title}>{title}</h1>
      <p className={styles.note}>화면을 준비하고 있어요</p>
    </section>
  );
}
