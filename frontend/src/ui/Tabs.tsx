import { Tabs as BaseTabs } from '@base-ui/react/tabs';
import { useLocation } from '@tanstack/react-router';
import { NavLink } from '../app/NavLink';
import styles from './Tabs.module.css';

// 화면 안 탭. DESIGN.md 6번 "화면 안 탭"

/** 누르면 주소가 바뀌는 탭(공연 상세의 영상, 곡, 명단): nav 안의 링크 목록 */
export function LinkTabs({ label, items }: { label: string; items: readonly { label: string; href: string }[] }) {
  const pathname = useLocation({ select: (location) => location.pathname });
  return (
    <nav aria-label={label} className={styles.bar}>
      {items.map((item) => {
        const current = pathname === item.href;
        return (
          <NavLink
            key={item.href}
            href={item.href}
            className={styles.tab}
            aria-current={current ? 'page' : undefined}
            data-selected={current || undefined}
          >
            {item.label}
          </NavLink>
        );
      })}
    </nav>
  );
}

interface StateTabsProps<T extends string> {
  label: string;
  value: T;
  onValueChange: (value: T) => void;
  items: readonly { value: T; label: string }[];
}

/** 주소를 바꾸지 않고 내용만 바꾸는 탭: tablist와 tab */
export function StateTabs<T extends string>({ label, value, onValueChange, items }: StateTabsProps<T>) {
  return (
    <BaseTabs.Root value={value} onValueChange={(next) => onValueChange(next as T)}>
      <BaseTabs.List aria-label={label} className={styles.bar}>
        {items.map((item) => (
          <BaseTabs.Tab key={item.value} value={item.value} className={styles.tab}>
            {item.label}
          </BaseTabs.Tab>
        ))}
      </BaseTabs.List>
    </BaseTabs.Root>
  );
}
