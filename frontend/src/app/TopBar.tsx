import { Bell } from 'lucide-react';
import { useNotificationStore } from '../notification/notificationStore';
import { TeamSwitchPopoverButton } from '../team/TeamSwitchButtons';
import type { MyTeam } from '../team/currentTeam';
import { NavLink } from './NavLink';
import { ariaCurrentOf } from './navItems';
import { NAV_LABELS, navHref, type NavSection, type NavState } from './navigation';
import styles from './TopBar.module.css';

interface TopBarProps {
  state: NavState;
  teamId: number | null;
  /** 지금 팀의 이름. 팀 목록을 받기 전이면 null */
  teamName: string | null;
  teams: MyTeam[] | undefined;
}

const TEXT_SECTIONS: readonly NavSection[] = ['home', 'performances', 'schedules', 'team'];

/** PC 위쪽 가로 바. 하위 화면에서도 그대로 둔다(DESIGN.md 6번) */
export function TopBar({ state, teamId, teamName, teams }: TopBarProps) {
  // 홈과 알림함은 모든 팀을 모아 보여 주므로 팀 바꾸기 자리를 비워 둔다
  const showTeamSwitch = state.section !== 'home' && state.section !== 'notifications';
  const bellCurrent = ariaCurrentOf('notifications', state);
  const hasNew = useNotificationStore((store) => store.hasNew);

  return (
    <header data-testid="top-bar" className={styles.bar}>
      <div data-testid="top-bar-inner" className={styles.inner}>
        <div data-testid="team-switch-slot" className={styles.teamSlot}>
          {showTeamSwitch && (
            <TeamSwitchPopoverButton teams={teams} teamId={teamId} teamName={teamName} section={state.section} />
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
            aria-label={hasNew ? `${NAV_LABELS.notifications}, 새 알림 있음` : NAV_LABELS.notifications}
            aria-current={bellCurrent}
            className={styles.bell}
          >
            <Bell aria-hidden size={24} strokeWidth={bellCurrent ? 2.5 : 2} />
            {hasNew && <span data-testid="new-dot" aria-hidden className={styles.dot} />}
          </NavLink>
        </nav>
      </div>
    </header>
  );
}
