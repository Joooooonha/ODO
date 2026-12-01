import { useId, type InputHTMLAttributes } from 'react';
import { useController } from 'react-hook-form';
import { CharCount } from './CharCount';
import { FieldError } from './FieldError';
import styles from './form.module.css';
import { joinIds } from './joinIds';

interface TextFieldProps {
  name: string;
  label: string;
  /** 안내 문구에는 실제 예시를 쓴다(예: "후렴 동작 정리") */
  placeholder?: string;
  maxLength?: number;
  type?: 'text' | 'url' | 'email' | 'tel' | 'password' | 'search';
  inputMode?: InputHTMLAttributes<HTMLInputElement>['inputMode'];
  autoComplete?: string;
  /** 칸 오른쪽 안에 붙는 단위(명, 원, 기) */
  unit?: string;
  /** 칸 아래의 안내(예: "한글과 영문만, 20자까지"). 오류가 있으면 오류 문구가 그 자리를 쓴다 */
  description?: string;
}

/** 한 줄 입력칸. DESIGN.md 6번 "입력칸" */
export function TextField({ name, label, maxLength, type = 'text', unit, description, ...rest }: TextFieldProps) {
  const id = useId();
  const {
    field: { ref: fieldRef, ...field },
    fieldState,
  } = useController({ name });
  const value = String(field.value ?? '');
  const error = fieldState.error?.message;
  const errorId = `${id}-error`;
  const unitId = `${id}-unit`;
  const descriptionId = `${id}-description`;

  return (
    <div className={styles.field}>
      <label htmlFor={id} className={styles.label}>
        {label}
      </label>
      <div className={styles.inputWrap}>
        <input
          {...rest}
          {...field}
          ref={fieldRef}
          id={id}
          type={type}
          value={value}
          maxLength={maxLength}
          className={styles.control}
          data-unit={unit ? '' : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={joinIds(unit && unitId, error ? errorId : description && descriptionId)}
        />
        {unit && (
          <span id={unitId} data-testid="field-unit" className={styles.unit}>
            {unit}
          </span>
        )}
      </div>
      <div className={styles.below}>
        <FieldError id={errorId} message={error} />
        {!error && description && (
          <span id={descriptionId} className={styles.description}>
            {description}
          </span>
        )}
        {maxLength !== undefined && <CharCount value={value} max={maxLength} />}
      </div>
    </div>
  );
}
