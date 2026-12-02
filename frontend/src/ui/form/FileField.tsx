import { useId, useRef, useState, type ChangeEvent } from 'react';
import { useController } from 'react-hook-form';
import { Button } from '../Button';
import { FieldError } from './FieldError';
import styles from './form.module.css';
import { formatFileSize } from './formatFileSize';

// 테스트와 화면이 같은 표기를 쓰도록 함께 내보낸다
// eslint-disable-next-line react-refresh/only-export-components
export { formatFileSize };

interface FileFieldProps {
  name: string;
  label: string;
  /** 고르기 전의 버튼 글자(예: "영상 고르기") */
  chooseLabel: string;
  /** 고른 뒤의 버튼 글자(예: "다른 영상 고르기") */
  changeLabel: string;
  /** 받는 확장자(예: ['.mp4', '.mov']) */
  accept: readonly string[];
  /** 받는 MIME 형식 */
  mimeTypes: readonly string[];
  maxBytes: number;
  typeError: string;
  sizeError: string;
  /** 칸 아래 안내(예: "mp4, mov · 1GB까지"). 오류가 있으면 오류가 대신 보인다 */
  hint?: string;
}

/**
 * 파일 고르기. 받는 형식만 고를 수 있게 하고, 형식이나 크기가 다르면 고르지 않고 바로 아래에 알린다.
 * 앞서 고른 파일은 그대로 둔다. DESIGN.md 6번 "파일 고르기"
 */
export function FileField(props: FileFieldProps) {
  const id = useId();
  const {
    field: { ref: fieldRef, ...field },
    fieldState,
  } = useController({ name: props.name });
  const file = field.value as File | null | undefined;
  const input = useRef<HTMLInputElement>(null);
  const [rejected, setRejected] = useState<string | null>(null);
  const error = rejected ?? fieldState.error?.message;
  const errorId = `${id}-error`;

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    const next = event.target.files?.[0];
    // 같은 파일을 다시 골라도 알 수 있게 비운다
    event.target.value = '';
    if (!next) return;
    // 일부 기기는 형식(MIME)을 비워 보내므로 확장자로도 확인한다
    const lower = next.name.toLowerCase();
    const typeOk = props.mimeTypes.includes(next.type) || props.accept.some((ext) => lower.endsWith(ext));
    if (!typeOk) return setRejected(props.typeError);
    if (next.size > props.maxBytes) return setRejected(props.sizeError);
    setRejected(null);
    field.onChange(next);
  }

  return (
    <div className={styles.field}>
      <label htmlFor={id} className={styles.label}>
        {props.label}
      </label>
      <input
        id={id}
        ref={input}
        type="file"
        tabIndex={-1}
        className="sr-only"
        accept={[...props.accept, ...props.mimeTypes].join(',')}
        onChange={handleChange}
      />
      {file && (
        <p className={styles.file}>
          <span className={styles.fileName}>{file.name}</span>
          <span className={styles.fileSize}>{formatFileSize(file.size)}</span>
        </p>
      )}
      <div>
        <Button
          ref={fieldRef}
          variant={file ? 'text' : 'secondary'}
          aria-describedby={error ? errorId : undefined}
          onClick={() => input.current?.click()}
        >
          {file ? props.changeLabel : props.chooseLabel}
        </Button>
      </div>
      <div className={styles.below}>
        {!error && props.hint && <span className={styles.description}>{props.hint}</span>}
        <FieldError id={errorId} message={error} />
      </div>
    </div>
  );
}
