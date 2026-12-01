import { Check } from 'lucide-react';
import { useId } from 'react';
import { useController } from 'react-hook-form';
import { FieldError } from './FieldError';
import styles from './form.module.css';

/** 체크박스: 여러 개를 고를 때. 옆의 라벨을 눌러도 바뀐다. DESIGN.md 6번 "체크박스와 토글" */
export function CheckboxField({ name, label }: { name: string; label: string }) {
  const id = useId();
  const {
    field: { ref: fieldRef, ...field },
    fieldState,
  } = useController({ name });
  const checked = Boolean(field.value);
  const error = fieldState.error?.message;
  const errorId = `${id}-error`;
  return (
    <div className={styles.field}>
      <label className={styles.toggleRow}>
        <button
          type="button"
          role="checkbox"
          ref={fieldRef}
          aria-checked={checked}
          aria-labelledby={`${id}-label`}
          aria-describedby={error ? errorId : undefined}
          className={styles.checkbox}
          onBlur={field.onBlur}
          onClick={() => field.onChange(!checked)}
        >
          <span className={styles.box}>{checked && <Check size={16} strokeWidth={3} aria-hidden="true" />}</span>
        </button>
        <span id={`${id}-label`}>{label}</span>
      </label>
      <div className={styles.below}>
        <FieldError id={errorId} message={error} />
      </div>
    </div>
  );
}
