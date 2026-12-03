import { useNotificationStore } from '../notification/notificationStore';
import styles from './BottomNav.module.css';
import { NavLink } from './NavLink';
import { NAV_ICONS, ariaCurrentOf } from './navItems';
import { NAV_LABELS, NAV_SECTIONS, navHref, type NavState } from './navigation';

interface BottomNavProps {
  state: NavState;
  teamId: number | null;
}

/** 휴대폰과 태블릿의 하단 내비게이션. 최상위 화면에만 둔다(DESIGN.md 6번) */
export function BottomNav({ state, teamId }: BottomNavProps) {
  const hasNew = useNotificationStore((store) => store.hasNew);
  return (
    <nav data-testid="bottom-nav" aria-label="메뉴" className={styles.nav}>
      <ul className={styles.list}>
        {NAV_SECTIONS.map((section) => {
          const Icon = NAV_ICONS[section];
          const current = ariaCurrentOf(section, state);
          const showDot = section === 'notifications' && hasNew;
          return (
            <li key={section} className={styles.item}>
              <NavLink
                href={navHref(section, teamId)}
                aria-current={current}
                aria-label={showDot ? `${NAV_LABELS[section]}, 새 알림 있음` : undefined}
                className={styles.link}
              >
                <span className={styles.iconWrap}>
                  <Icon aria-hidden size={24} strokeWidth={current ? 2.5 : 2} />
                  {showDot && <span data-testid="new-dot" aria-hidden className={styles.dot} />}
                </span>
                <span>{NAV_LABELS[section]}</span>
              </NavLink>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
