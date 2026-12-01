import { Menu } from '@base-ui/react/menu';
import { MoreVertical } from 'lucide-react';
import { useState } from 'react';
import { IconButton } from './IconButton';
import styles from './MoreMenu.module.css';
import { Sheet } from './Sheet';
import { DESKTOP_QUERY, useMediaQuery } from './useMediaQuery';

export interface MoreMenuItem {
  label: string;
  onSelect: () => void;
  /** 삭제처럼 되돌릴 수 없는 행동. 맨 아래에 위험 색으로 두고, 고르면 확인 대화상자로 넘어간다(메뉴는 닫힌다) */
  danger?: boolean;
}

/** 위험한 행동을 맨 아래로 */
function ordered(items: readonly MoreMenuItem[]): MoreMenuItem[] {
  return [...items.filter((item) => !item.danger), ...items.filter((item) => item.danger)];
}

/**
 * 더 보기 메뉴: 화면이나 항목에 딸린 덜 쓰는 행동. 휴대폰은 시트에 행 목록, PC는 버튼 바로 아래 팝오버.
 * DESIGN.md 6번 "더 보기 메뉴"
 */
export function MoreMenu({ items, label = '더 보기' }: { items: readonly MoreMenuItem[]; label?: string }) {
  const desktop = useMediaQuery(DESKTOP_QUERY);
  const list = ordered(items);
  return desktop ? <PopoverMenu items={list} label={label} /> : <SheetMenu items={list} label={label} />;
}

function PopoverMenu({ items, label }: { items: MoreMenuItem[]; label: string }) {
  return (
    <Menu.Root>
      <Menu.Trigger render={<IconButton label={label} icon={MoreVertical} />} />
      <Menu.Portal>
        <Menu.Positioner side="bottom" align="end" sideOffset={4} className={styles.positioner}>
          <Menu.Popup className={styles.popover}>
            {items.map((item) => (
              <Menu.Item
                key={item.label}
                className={styles.popoverItem}
                data-danger={item.danger ? 'true' : undefined}
                onClick={item.onSelect}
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

function SheetMenu({ items, label }: { items: MoreMenuItem[]; label: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <IconButton label={label} icon={MoreVertical} onClick={() => setOpen(true)} aria-haspopup="dialog" />
      <Sheet open={open} onOpenChange={setOpen} title={label}>
        <ul className={styles.sheetList}>
          {items.map((item) => (
            <li key={item.label}>
              <button
                type="button"
                className={styles.sheetItem}
                data-danger={item.danger ? 'true' : undefined}
                onClick={() => {
                  setOpen(false);
                  item.onSelect();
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
