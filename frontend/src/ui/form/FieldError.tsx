import { CircleAlert } from 'lucide-react';
import styles from './form.module.css';

/** 칸 바로 아래의 오류: 오류 아이콘과 문구. 화면 읽기 프로그램이 바로 읽는다 */
export function FieldError({ id, message }: { id: string; message: string | undefined }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className={styles.error}>
      <CircleAlert size={16} aria-hidden="true" className={styles.errorIcon} />
      <span>{message}</span>
    </p>
  );
}
