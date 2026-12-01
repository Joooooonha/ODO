import { ChevronDown } from 'lucide-react';
import type { ComponentProps } from 'react';
import styles from './form.module.css';

interface SelectBoxProps extends Omit<ComponentProps<'select'>, 'className' | 'children'> {
  options: readonly { value: string; label: string }[];
  /** 아직 고르지 않았을 때(값이 빈 글) 보여 줄 글 */
  emptyLabel?: string;
}

/** 브라우저 기본 고르기 칸을 입력칸 모양으로 */
export function SelectBox({ options, emptyLabel, value, ...rest }: SelectBoxProps) {
  return (
    <span className={styles.inputWrap}>
      <select {...rest} value={value} className={`${styles.control} ${styles.select}`}>
        {value === '' && emptyLabel && (
          <option value="" disabled>
            {emptyLabel}
          </option>
        )}
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <ChevronDown size={20} aria-hidden="true" className={styles.chevron} />
    </span>
  );
}
