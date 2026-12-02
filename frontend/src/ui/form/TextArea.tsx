import { useCallback, useEffect, useId, useLayoutEffect, useRef } from 'react';
import { useController } from 'react-hook-form';
import { CharCount } from './CharCount';
import { FieldError } from './FieldError';
import styles from './form.module.css';

/** 글 높이에 칸을 맞춘다(최대 높이는 CSS) */
function fitHeight(node: HTMLTextAreaElement) {
  node.style.height = 'auto';
  const border = node.offsetHeight - node.clientHeight;
  node.style.height = `${node.scrollHeight + border}px`;
}

interface TextAreaProps {
  name: string;
  label: string;
  placeholder?: string;
  maxLength?: number;
  /**
   * 제한을 입력 막기에 쓰지 않고 글자 수 표시와 검사에만 맡긴다. 브라우저 기본 제한은 UTF-16 단위라 이모지를 2자로 세므로,
   * 이모지를 허용하고 코드 포인트로 세는 칸(팀 소개)에 쓴다. 넘으면 글자 수가 제한 색이 되고 검사가 막는다.
   */
  softLimit?: boolean;
  /** 칸 아래의 안내. 오류가 있으면 오류 문구가 그 자리를 쓴다 */
  description?: string;
}

/**
 * 여러 줄 입력칸. 처음 3줄 높이이고, 글이 늘면 8줄까지 커진 뒤 칸 안에서 스크롤한다(최대 높이는 CSS).
 * DESIGN.md 6번 "여러 줄 입력칸"
 */
export function TextArea({ name, label, placeholder, maxLength, softLimit = false, description }: TextAreaProps) {
  const id = useId();
  const {
    field: { ref: fieldRef, ...field },
    fieldState,
  } = useController({ name });
  const value = String(field.value ?? '');
  const error = fieldState.error?.message;
  const errorId = `${id}-error`;
  const descriptionId = `${id}-description`;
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
    if (element.current) fitHeight(element.current);
  }, [value]);

  // 화면을 돌리거나 창 너비가 바뀌면 줄바꿈이 달라지므로 다시 잰다. 높이만 바뀐 알림은 무시한다
  useEffect(() => {
    const node = element.current;
    if (!node || typeof ResizeObserver === 'undefined') return;
    let width = node.offsetWidth;
    const observer = new ResizeObserver(() => {
      if (node.offsetWidth === width) return;
      width = node.offsetWidth;
      fitHeight(node);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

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
        maxLength={softLimit ? undefined : maxLength}
        className={`${styles.control} ${styles.textarea}`}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : description ? descriptionId : undefined}
        onChange={field.onChange}
        onBlur={field.onBlur}
      />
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
