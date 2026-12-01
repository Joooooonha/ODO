import { useId } from 'react';
import { useController } from 'react-hook-form';
import { FieldError } from './FieldError';
import styles from './form.module.css';
import { joinIds } from './joinIds';

interface ToggleFieldProps {
  name: string;
  label: string;
  /** 라벨 아래 설명 */
  description?: string;
}

/** 토글: 켜고 끄는 설정 하나. 켜짐과 꺼짐은 색과 손잡이 위치로 구분한다. DESIGN.md 6번 "체크박스와 토글" */
export function ToggleField({ name, label, description }: ToggleFieldProps) {
  const id = useId();
  const {
    field: { ref: fieldRef, ...field },
    fieldState,
  } = useController({ name });
  const checked = Boolean(field.value);
  const error = fieldState.error?.message;
  const errorId = `${id}-error`;
  const descriptionId = `${id}-description`;
  return (
    <div className={styles.field}>
      <label className={`${styles.toggleRow} ${styles.toggleBetween}`}>
        <span id={`${id}-label`}>{label}</span>
        <button
          type="button"
          role="switch"
          ref={fieldRef}
          aria-checked={checked}
          aria-labelledby={`${id}-label`}
          aria-describedby={joinIds(description && descriptionId, error && errorId)}
          className={styles.switch}
          onBlur={field.onBlur}
          onClick={() => field.onChange(!checked)}
        >
          <span className={styles.track}>
            <span className={styles.thumb} />
          </span>
        </button>
      </label>
      {description && (
        <p id={descriptionId} className={styles.description}>
          {description}
        </p>
      )}
      <div className={styles.below}>
        <FieldError id={errorId} message={error} />
      </div>
    </div>
  );
}
