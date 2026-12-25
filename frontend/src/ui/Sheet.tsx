import { Dialog } from '@base-ui/react/dialog';
import { ArrowLeft, X } from 'lucide-react';
import type { ReactNode, RefObject } from 'react';
import { IconButton } from './IconButton';
import styles from './Sheet.module.css';
import { useOpener } from './useOpener';

interface SheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 시트의 제목이자 접근성 이름 */
  title: string;
  children: ReactNode;
  /** 시트 아래 고정 영역(주요 버튼). PC에서는 대화상자 맨 아래에 둔다 */
  footer?: ReactNode;
  /** 시트 안의 다음 단계일 때: 왼쪽 위 뒤로 버튼이나 안드로이드 뒤로 가기를 누르면 앞 단계로 내용을 바꾼다(새 시트를 띄우지 않는다) */
  onBack?: () => void;
  /** 열리거나 닫히는 움직임이 다 끝났을 때 */
  onOpenChangeComplete?: (open: boolean) => void;
  /** 닫으면 포커스를 연 요소로 돌려놓을지. 연 쪽이 직접 포커스를 옮길 때(더 보기 메뉴)만 끈다 */
  returnFocus?: boolean;
  /** 열면 포커스를 둘 요소(예: 입력칸). 없으면 Base UI가 첫 요소(닫기 버튼)에 둔다 */
  initialFocus?: RefObject<HTMLElement | null>;
}

/**
 * 내용을 담는 층. 휴대폰은 아래에서 올라오는 시트, PC는 화면 가운데 대화상자다(모양은 CSS가 화면 너비로 바꾼다).
 * DESIGN.md 6번 "시트와 대화상자"
 */
export function Sheet({
  open,
  onOpenChange,
  title,
  children,
  footer,
  onBack,
  onOpenChangeComplete,
  returnFocus = true,
  initialFocus,
}: SheetProps) {
  const opener = useOpener(open);
  return (
    <Dialog.Root open={open} onOpenChange={(next) => onOpenChange(next)} onOpenChangeComplete={onOpenChangeComplete}>
      <Dialog.Portal>
        <Dialog.Backdrop data-testid="overlay-backdrop" className={styles.backdrop} />
        <Dialog.Popup className={styles.sheet} initialFocus={initialFocus} finalFocus={returnFocus ? opener : false}>
          <div data-testid="sheet-handle" aria-hidden="true" className={styles.handle} />
          <div className={styles.header}>
            {onBack && <IconButton label="뒤로" icon={ArrowLeft} onClick={onBack} data-sheet-back="" />}
            <Dialog.Title className={styles.title}>{title}</Dialog.Title>
            <Dialog.Close render={<IconButton label="닫기" icon={X} />} />
          </div>
          <div className={styles.body}>{children}</div>
          {footer && <div className={styles.footer}>{footer}</div>}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
