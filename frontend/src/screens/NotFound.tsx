import { Link } from '@tanstack/react-router';
import styles from './Placeholder.module.css';

/** 없는 주소, 또는 주소의 팀과 자료의 팀이 다를 때(02_TeamSpace_spec.md "지금 팀") */
export function NotFound() {
  return (
    <section data-testid="screen-not-found" className={styles.screen}>
      <h1 className={styles.title}>찾을 수 없어요</h1>
      <p className={styles.note}>
        주소가 바뀌었거나 볼 수 없는 화면이에요. <Link to="/">홈으로</Link>
      </p>
    </section>
  );
}
