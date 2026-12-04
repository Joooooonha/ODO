import { Popover } from '@base-ui/react/popover';
import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import type { NavSection } from '../app/navigation';
import type { MyTeam } from './currentTeam';
import { TeamSwitchPanel } from './TeamSwitchPanel';
import styles from './TeamSwitcher.module.css';

interface TeamSwitcherProps {
  teams: MyTeam[] | undefined;
  teamId: number | null;
  /** 지금 팀의 이름. 팀 목록을 받기 전이거나 팀이 없으면 null */
  teamName: string | null;
  section: NavSection | null;
  /** bar는 휴대폰 상단 바, top은 PC 위쪽 바. 화면 너비에 따라 한쪽만 보인다 */
  placement: 'bar' | 'top';
  /** 휴대폰에서 스크롤한 뒤의 한 줄 상자 */
  compact?: boolean;
}

const EYEBROW = '팀 스페이스';

/** 상자와 머리글의 화면 읽기 이름. 보이는 글자("팀 스페이스 블랙홀")를 그대로 담아야 음성 제어로도 누를 수 있다(WCAG 2.5.3) */
const labelOf = (teamName: string | null, action: '팀 바꾸기' | '닫기') => {
  if (teamName) return `${EYEBROW} ${teamName}, ${action}`;
  return action === '닫기' ? '팀 바꾸기, 닫기' : action;
};

/** 상자와 카드 머리글이 같이 쓰는 내용: 머리말, 팀 이름(한 줄, 말줄임), 꺾쇠. 같아야 상자가 늘어난 것으로 보인다 */
function Face({ teamName, compact }: { teamName: string | null; compact: boolean }) {
  return (
    <>
      <span className={styles.text}>
        {teamName && (
          <span className={styles.eyebrow} hidden={compact}>
            {EYEBROW}
          </span>
        )}{' '}
        <span className={styles.name}>{teamName ?? '팀 바꾸기'}</span>
      </span>
      <ChevronDown aria-hidden size={20} className={styles.chevron} />
    </>
  );
}

/**
 * 팀 바꾸기: 상자를 누르면 그 상자가 같은 자리에서 늘어나 팀 목록 카드가 된다(휴대폰과 PC가 같다).
 * DESIGN.md 6번 "팀 바꾸기 자리", "팀 목록 카드"
 */
export function TeamSwitcher({ teams, teamId, teamName, section, placement, compact = false }: TeamSwitcherProps) {
  const [open, setOpen] = useState(false);
  const size = placement === 'top' ? 'top' : compact ? 'compact' : 'large';
  return (
    // 포커스만 가둔다. 라이브러리의 스크롤 잠금은 스크롤 위치가 바뀐 것으로 읽힐 수 있어, 위치를 그대로 두는 CSS 잠금을 쓴다
    <Popover.Root
      open={open}
      // 바깥 누름은 어두운 배경의 click 하나로 닫는다. 라이브러리가 누르는 순간 닫으면 환경에 따라 포커스가 상자로 돌아오지 않는다
      onOpenChange={(next, details) => (details.reason === 'outside-press' ? details.cancel() : setOpen(next))}
      modal="trap-focus"
    >
      <Popover.Trigger aria-label={labelOf(teamName, '팀 바꾸기')} className={styles.box} data-size={size}>
        <Face teamName={teamName} compact={compact} />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Backdrop
          data-testid="team-switch-backdrop"
          className={styles.backdrop}
          onClick={() => setOpen(false)}
        />
        <Popover.Positioner
          side="bottom"
          align="start"
          // 상자 위에 겹쳐, 왼쪽 위가 상자와 같게 한다
          sideOffset={({ anchor }) => -anchor.height}
          collisionAvoidance={{ side: 'none', align: 'shift', fallbackAxisSide: 'none' }}
          positionMethod="fixed"
          className={styles.positioner}
        >
          <Popover.Popup
            aria-label="팀 바꾸기"
            data-testid="team-switch-popover"
            className={styles.card}
            data-size={size}
          >
            <Popover.Close aria-label={labelOf(teamName, '닫기')} className={styles.header} data-size={size}>
              <Face teamName={teamName} compact={compact} />
            </Popover.Close>
            <div className={styles.fold}>
              <div className={styles.scroll}>
                <TeamSwitchPanel teams={teams} currentTeamId={teamId} section={section} onDone={() => setOpen(false)} />
              </div>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
