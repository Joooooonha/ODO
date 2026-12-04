import { Check } from 'lucide-react';
import styles from './form.module.css';

interface CheckboxProps {
  /** 옆 글자를 `<label htmlFor>`로 이으려면 */
  id?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
  /** 화면 읽기 프로그램용 이름(예: "24기 박준하 명단에 넣기") */
  label: string;
}

/** 체크박스 상자만(누를 수 있는 영역 44px). 옆 글자는 쓰는 쪽이 둔다. DESIGN.md 6번 "체크박스와 토글" */
export function Checkbox({ id, checked, disabled = false, onChange, label }: CheckboxProps) {
  return (
    <button
      id={id}
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className={styles.checkbox}
      onClick={() => onChange(!checked)}
    >
      <span className={styles.box}>{checked && <Check size={16} strokeWidth={3} aria-hidden="true" />}</span>
    </button>
  );
}
