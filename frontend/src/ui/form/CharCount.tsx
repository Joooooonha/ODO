import { countChars } from './countChars';
import styles from './form.module.css';

/**
 * 글자 수 `12/300`. 서버와 같이 NFC로 합친 뒤 유니코드 코드 포인트로 센다(countChars).
 * 제한에 닿으면 색을 바꾼다. DESIGN.md 6번 "입력칸"
 */
export function CharCount({ value, max }: { value: string; max: number }) {
  const length = countChars(value);
  return (
    <span data-testid="char-count" data-limit={length >= max || undefined} className={styles.count}>
      {length}/{max}
    </span>
  );
}
