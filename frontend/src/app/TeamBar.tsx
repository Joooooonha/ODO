import { TeamSwitcher } from '../team/TeamSwitcher';
import type { MyTeam } from '../team/currentTeam';
import { useScrolled } from '../ui/useScrolled';
import type { NavSection } from './navigation';
import styles from './TeamBar.module.css';

interface TeamBarProps {
  teams: MyTeam[] | undefined;
  teamId: number | null;
  teamName: string | null;
  section: NavSection | null;
}

/**
 * 휴대폰의 최상위 화면(공연, 일정, 팀) 맨 위 상단 바: 왼쪽에 팀 바꾸기, 오른쪽은 비운다.
 * 화면 바탕과 같은 색이고 스크롤하면 낮아지며 아래에 선이 생긴다. PC에서는 위쪽 가로 바가 대신한다.
 * 02_TeamSpace_spec.md "팀 바꾸기 자리", DESIGN.md 6번 "상단 바"
 */
export function TeamBar({ teams, teamId, teamName, section }: TeamBarProps) {
  const scrolled = useScrolled();
  return (
    <>
      {/* 고정한 상단 바가 가리는 만큼 내용을 내린다. 팀 목록을 받기 전에도 자리를 잡아 두어, 받은 뒤에 내용이 밀리지 않는다 */}
      <div aria-hidden="true" className={styles.spacer} />
      {/* 팀 이름이 정해진 뒤에 그린다. 그전에는 이름 없는 버튼이 잠깐 보이는 것을 피한다 */}
      {teams && (
        <div data-testid="team-bar" data-scrolled={scrolled || undefined} className={styles.bar}>
          <div className={styles.inner}>
            <TeamSwitcher
              placement="bar"
              compact={scrolled}
              teams={teams}
              teamId={teamId}
              teamName={teamName}
              section={section}
            />
          </div>
        </div>
      )}
    </>
  );
}
