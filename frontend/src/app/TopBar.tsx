import { Bell, ChevronDown } from 'lucide-react';
import { NavLink } from './NavLink';
import { ariaCurrentOf } from './navItems';
import { NAV_LABELS, navHref, type NavSection, type NavState } from './navigation';
import styles from './TopBar.module.css';

interface TopBarProps {
  state: NavState;
  teamId: number | null;
}

const TEXT_SECTIONS: readonly NavSection[] = ['home', 'performances', 'schedules', 'team'];

/** PC 위쪽 가로 바. 하위 화면에서도 그대로 둔다(DESIGN.md 6번) */
export function TopBar({ state, teamId }: TopBarProps) {
  // 홈과 알림함은 모든 팀을 모아 보여 주므로 팀 바꾸기 자리를 비워 둔다
  const showTeamSwitch = state.section !== 'home' && state.section !== 'notifications';
  const bellCurrent = ariaCurrentOf('notifications', state);

  return (
    <header data-testid="top-bar" className={styles.bar}>
      <div data-testid="top-bar-inner" className={styles.inner}>
        <div data-testid="team-switch-slot" className={styles.teamSlot}>
          {showTeamSwitch && (
            // 팀 이름과 팀 바꾸기 팝오버는 다음 PR(로그인 상태와 지금 팀)에서 채운다
            <button type="button" aria-label="팀 바꾸기" className={styles.teamButton}>
              <ChevronDown aria-hidden size={20} />
            </button>
          )}
        </div>
        <nav aria-label="메뉴" className={styles.menu}>
          {TEXT_SECTIONS.map((section) => (
            <NavLink
              key={section}
              href={navHref(section, teamId)}
              aria-current={ariaCurrentOf(section, state)}
              className={styles.textLink}
            >
              {NAV_LABELS[section]}
            </NavLink>
          ))}
          <NavLink
            href={navHref('notifications', teamId)}
            aria-label={NAV_LABELS.notifications}
            aria-current={bellCurrent}
            className={styles.bell}
          >
            <Bell aria-hidden size={24} strokeWidth={bellCurrent ? 2.5 : 2} />
          </NavLink>
        </nav>
      </div>
    </header>
  );
}
