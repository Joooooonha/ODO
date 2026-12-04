import { useId } from 'react';
import { useController } from 'react-hook-form';
import { FieldError } from './FieldError';
import styles from './form.module.css';

/** 날짜: 브라우저 기본 날짜 입력을 입력칸 모양으로. 값은 YYYY-MM-DD(한국 시간). DESIGN.md 6번 "날짜와 시각 입력" */
export function DateField({ name, label }: { name: string; label: string }) {
  const id = useId();
  const {
    field: { ref: fieldRef, ...field },
    fieldState,
  } = useController({ name });
  const error = fieldState.error?.message;
  const errorId = `${id}-error`;
  const value = String(field.value ?? '');
  return (
    <div className={styles.field}>
      <label htmlFor={id} className={styles.label}>
        {label}
      </label>
      <span className={styles.inputWrap}>
        <input
          {...field}
          ref={fieldRef}
          id={id}
          type="date"
          value={value}
          className={styles.control}
          data-empty={value === '' || undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
        />
        {value === '' && (
          <span aria-hidden="true" className={styles.datePlaceholder}>
            날짜 고르기
          </span>
        )}
      </span>
      <div className={styles.below}>
        <FieldError id={errorId} message={error} />
      </div>
    </div>
  );
}
