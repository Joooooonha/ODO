import { useId } from 'react';
import { useController } from 'react-hook-form';
import { formatDuration } from '../../time/format';
import { FieldError } from './FieldError';
import styles from './form.module.css';
import { SelectBox } from './SelectBox';

/** 30분부터 24시간까지 30분 단위 */
const DURATIONS = Array.from({ length: 48 }, (_, index) => {
  const minutes = (index + 1) * 30;
  return { value: String(minutes), label: formatDuration(minutes) };
});

/** 연습 시간: 고르기 칸 하나. 값은 분 단위 숫자. DESIGN.md 6번 "날짜와 시각 입력" */
export function DurationField({ name, label }: { name: string; label: string }) {
  const id = useId();
  const {
    field: { ref: fieldRef, ...field },
    fieldState,
  } = useController({ name });
  const error = fieldState.error?.message;
  const errorId = `${id}-error`;
  return (
    <div className={styles.field}>
      <label htmlFor={id} className={styles.label}>
        {label}
      </label>
      <SelectBox
        id={id}
        ref={fieldRef}
        name={field.name}
        value={field.value == null ? '' : String(field.value)}
        options={DURATIONS}
        emptyLabel="고르기"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        onBlur={field.onBlur}
        onChange={(event) => field.onChange(Number(event.target.value))}
      />
      <div className={styles.below}>
        <FieldError id={errorId} message={error} />
      </div>
    </div>
  );
}
