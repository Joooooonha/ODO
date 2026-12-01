import { AlertDialog } from '@base-ui/react/alert-dialog';
import { useRef } from 'react';
import { Button } from './Button';
import styles from './ConfirmDialog.module.css';
import { useOpener } from './useOpener';

interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 무엇이 일어나는지(예: "이 영상을 삭제할까요?") */
  title: string;
  description?: string;
  /** 행동 이름(예: "삭제"). 위험 글자 버튼으로 둔다 */
  confirmLabel: string;
  onConfirm: () => void;
  /** 행동을 처리하는 중 */
  pending?: boolean;
}

/**
 * 되돌릴 수 없는 행동(삭제, 비우기, 쓰던 내용 버리기)을 묻는 층. 휴대폰에서도 시트가 아니라 화면 가운데에 띄운다.
 * DESIGN.md 6번 "시트와 대화상자"
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  onConfirm,
  pending = false,
}: ConfirmDialogProps) {
  // 처음 포커스는 "취소"에 둔다. 되돌릴 수 없는 행동을 실수로 누르지 않게
  const cancelRef = useRef<HTMLButtonElement>(null);
  const opener = useOpener(open);
  return (
    <AlertDialog.Root open={open} onOpenChange={(next) => onOpenChange(next)}>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop data-testid="overlay-backdrop" className={styles.backdrop} />
        <AlertDialog.Popup className={styles.dialog} initialFocus={cancelRef} finalFocus={opener}>
          <AlertDialog.Title className={styles.title}>{title}</AlertDialog.Title>
          {description && (
            <AlertDialog.Description className={styles.description}>{description}</AlertDialog.Description>
          )}
          <div className={styles.actions}>
            <AlertDialog.Close render={<Button variant="secondary" ref={cancelRef} />}>취소</AlertDialog.Close>
            <Button variant="danger" pending={pending} onClick={onConfirm}>
              {confirmLabel}
            </Button>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
