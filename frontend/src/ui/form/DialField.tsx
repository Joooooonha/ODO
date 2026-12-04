import { ChevronDown } from 'lucide-react';
import { useId, useState, type ReactNode, type Ref } from 'react';
import { Button } from '../Button';
import { Sheet } from '../Sheet';
import styles from './dial.module.css';
import { FieldError } from './FieldError';
import formStyles from './form.module.css';

interface DialFieldProps {
  label: string;
  /** 칸에 보이는 값. 고르기 전이면 null */
  shown: string | null;
  placeholder: string;
  error?: string;
  /** 칸 아래의 안내 */
  hint?: ReactNode;
  buttonRef: Ref<HTMLButtonElement>;
  /** 시트를 열기 직전: 다이얼의 처음 위치를 정한다 */
  onOpen: () => void;
  onConfirm: () => void;
  /** 시트가 닫힐 때(확인 포함) */
  onClose: () => void;
  /** 다이얼의 열들 */
  children: ReactNode;
}

/** 누르면 다이얼 시트가 열리는 칸. "확인"을 눌러야 값이 바뀐다. DESIGN.md 6번 "날짜와 시각 입력" */
export function DialField({
  label,
  shown,
  placeholder,
  error,
  hint,
  buttonRef,
  onOpen,
  onConfirm,
  onClose,
  children,
}: DialFieldProps) {
  const id = useId();
  const labelId = `${id}-label`;
  const valueId = `${id}-value`;
  const errorId = `${id}-error`;
  const [open, setOpen] = useState(false);

  function change(next: boolean) {
    setOpen(next);
    if (!next) onClose();
  }

  return (
    <div className={formStyles.field}>
      <span id={labelId} className={formStyles.label}>
        {label}
      </span>
      <div role="group" aria-labelledby={labelId}>
        <button
          ref={buttonRef}
          type="button"
          className={`${formStyles.control} ${formStyles.trigger}`}
          aria-labelledby={`${labelId} ${valueId}`}
          aria-haspopup="dialog"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          onClick={() => {
            onOpen();
            setOpen(true);
          }}
        >
          <span id={valueId} className={shown === null ? formStyles.triggerPlaceholder : formStyles.triggerValue}>
            {shown ?? placeholder}
          </span>
          <ChevronDown size={20} aria-hidden="true" />
        </button>
      </div>
      <div className={formStyles.below}>
        <FieldError id={errorId} message={error} />
      </div>
      <div className={formStyles.below}>{hint}</div>
      <Sheet
        open={open}
        onOpenChange={change}
        title={label}
        footer={
          <Button
            variant="primary"
            block
            onClick={() => {
              onConfirm();
              change(false);
            }}
          >
            확인
          </Button>
        }
      >
        <div className={styles.dial}>{children}</div>
      </Sheet>
    </div>
  );
}
