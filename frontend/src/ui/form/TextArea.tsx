import { useCallback, useId, useLayoutEffect, useRef } from 'react';
import { useController } from 'react-hook-form';
import { CharCount } from './CharCount';
import { FieldError } from './FieldError';
import styles from './form.module.css';

interface TextAreaProps {
  name: string;
  label: string;
  placeholder?: string;
  maxLength?: number;
}

/**
 * 여러 줄 입력칸. 처음 3줄 높이이고, 글이 늘면 8줄까지 커진 뒤 칸 안에서 스크롤한다(최대 높이는 CSS).
 * DESIGN.md 6번 "여러 줄 입력칸"
 */
export function TextArea({ name, label, placeholder, maxLength }: TextAreaProps) {
  const id = useId();
  const {
    field: { ref: fieldRef, ...field },
    fieldState,
  } = useController({ name });
  const value = String(field.value ?? '');
  const error = fieldState.error?.message;
  const errorId = `${id}-error`;
  const element = useRef<HTMLTextAreaElement | null>(null);
  const setRef = useCallback(
    (node: HTMLTextAreaElement | null) => {
      element.current = node;
      fieldRef(node);
    },
    [fieldRef],
  );

  // 내용에 맞춰 높이를 정한다. field-sizing CSS는 지원하지 않는 브라우저가 있어 직접 잰다
  useLayoutEffect(() => {
    const node = element.current;
    if (!node) return;
    node.style.height = 'auto';
    const border = node.offsetHeight - node.clientHeight;
    node.style.height = `${node.scrollHeight + border}px`;
  }, [value]);

  return (
    <div className={styles.field}>
      <label htmlFor={id} className={styles.label}>
        {label}
      </label>
      <textarea
        id={id}
        name={field.name}
        ref={setRef}
        rows={3}
        value={value}
        placeholder={placeholder}
        maxLength={maxLength}
        className={`${styles.control} ${styles.textarea}`}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        onChange={field.onChange}
        onBlur={field.onBlur}
      />
      <div className={styles.below}>
        <FieldError id={errorId} message={error} />
        {maxLength !== undefined && <CharCount value={value} max={maxLength} />}
      </div>
    </div>
  );
}
