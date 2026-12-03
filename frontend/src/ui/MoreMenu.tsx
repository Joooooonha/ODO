import { Menu } from '@base-ui/react/menu';
import { MoreVertical } from 'lucide-react';
import { useCallback, useRef, useState } from 'react';
import { IconButton } from './IconButton';
import styles from './MoreMenu.module.css';
import { Sheet } from './Sheet';
import { DESKTOP_QUERY, useMediaQuery } from './useMediaQuery';

export interface MoreMenuItem {
  label: string;
  onSelect: () => void;
  /** 삭제처럼 되돌릴 수 없는 행동. 맨 아래에 위험 색으로 두고, 고르면 메뉴가 닫힌 뒤 확인 대화상자로 넘어간다 */
  danger?: boolean;
}

/**
 * 메뉴가 다 닫힌 뒤: 포커스를 "더 보기" 버튼에 주고, 고른 항목이 있으면 그 행동을 부른다(PR 25 리뷰).
 * 메뉴 스스로 포커스를 돌려놓게 두면 그 동작이 늦게 와서, 뒤이어 열린 확인 대화상자의 처음 포커스("취소")를 빼앗는다.
 * 그래서 메뉴 쪽의 포커스 돌려놓기는 끄고 여기서 한다. 확인 대화상자는 "더 보기"를 연 요소로 기억해 닫을 때 그곳으로 돌아간다.
 */
function useAfterClose() {
  const trigger = useRef<HTMLButtonElement>(null);
  const pending = useRef<(() => void) | null>(null);
  const later = useCallback((action: () => void) => {
    pending.current = action;
  }, []);
  const onOpenChangeComplete = useCallback((open: boolean) => {
    if (open) return;
    const action = pending.current;
    pending.current = null;
    trigger.current?.focus({ preventScroll: true });
    action?.();
  }, []);
  return { trigger, later, onOpenChangeComplete };
}

/** 위험한 행동을 맨 아래로 */
function ordered(items: readonly MoreMenuItem[]): MoreMenuItem[] {
  return [...items.filter((item) => !item.danger), ...items.filter((item) => item.danger)];
}

/**
 * 더 보기 메뉴: 화면이나 항목에 딸린 덜 쓰는 행동. 휴대폰은 시트에 행 목록, PC는 버튼 바로 아래 팝오버.
 * DESIGN.md 6번 "더 보기 메뉴"
 */
export function MoreMenu({
  items,
  label = '더 보기',
  tone = 'default',
}: {
  items: readonly MoreMenuItem[];
  label?: string;
  /** 영상 위에 올릴 때 video */
  tone?: 'default' | 'video';
}) {
  const desktop = useMediaQuery(DESKTOP_QUERY);
  const list = ordered(items);
  return desktop ? (
    <PopoverMenu items={list} label={label} tone={tone} />
  ) : (
    <SheetMenu items={list} label={label} tone={tone} />
  );
}

function PopoverMenu({ items, label, tone }: { items: MoreMenuItem[]; label: string; tone: 'default' | 'video' }) {
  const { trigger, later, onOpenChangeComplete } = useAfterClose();
  return (
    <Menu.Root onOpenChangeComplete={onOpenChangeComplete}>
      <Menu.Trigger ref={trigger} render={<IconButton label={label} icon={MoreVertical} tone={tone} />} />
      <Menu.Portal>
        <Menu.Positioner side="bottom" align="end" sideOffset={4} className={styles.positioner}>
          <Menu.Popup className={styles.popover} finalFocus={false}>
            {items.map((item) => (
              <Menu.Item
                key={item.label}
                className={styles.popoverItem}
                data-danger={item.danger ? 'true' : undefined}
                onClick={() => later(item.onSelect)}
              >
                {item.label}
              </Menu.Item>
            ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

function SheetMenu({ items, label, tone }: { items: MoreMenuItem[]; label: string; tone: 'default' | 'video' }) {
  const [open, setOpen] = useState(false);
  const { trigger, later, onOpenChangeComplete } = useAfterClose();
  return (
    <>
      <IconButton
        ref={trigger}
        label={label}
        icon={MoreVertical}
        tone={tone}
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
      />
      <Sheet
        open={open}
        onOpenChange={setOpen}
        title={label}
        onOpenChangeComplete={onOpenChangeComplete}
        returnFocus={false}
      >
        <ul className={styles.sheetList}>
          {items.map((item) => (
            <li key={item.label}>
              <button
                type="button"
                className={styles.sheetItem}
                data-danger={item.danger ? 'true' : undefined}
                onClick={() => {
                  later(item.onSelect);
                  setOpen(false);
                }}
              >
                {item.label}
              </button>
            </li>
          ))}
        </ul>
      </Sheet>
    </>
  );
}
