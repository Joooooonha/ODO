import { Popover } from '@base-ui/react/popover';
import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import type { NavSection } from '../app/navigation';
import { Sheet } from '../ui/Sheet';
import type { MyTeam } from './currentTeam';
import { TeamSwitchPanel } from './TeamSwitchPanel';
import styles from './TeamSwitchButtons.module.css';

interface TeamSwitchProps {
  teams: MyTeam[] | undefined;
  teamId: number | null;
  /** 지금 팀의 이름. 팀 목록을 받기 전이면 null */
  teamName: string | null;
  section: NavSection | null;
}

/** 두 버튼(휴대폰 상단 바, PC 위쪽 바)의 화면 읽기 이름은 같다. 화면 너비에 따라 한쪽만 보인다 */
const labelOf = (teamName: string | null) => (teamName ? `팀 바꾸기, 지금 ${teamName}` : '팀 바꾸기');

/** 팀 이름(한 줄, 넘치면 말줄임) 뒤에 아래 꺾쇠. DESIGN.md 6번 "팀 바꾸기 자리" */
function Label({ teamName }: { teamName: string | null }) {
  return (
    <>
      <span className={styles.name}>{teamName}</span>
      <ChevronDown aria-hidden size={20} />
    </>
  );
}

/** 휴대폰: 상단 바의 팀 바꾸기. 누르면 시트가 열린다 */
export function TeamSwitchSheetButton({ teams, teamId, teamName, section }: TeamSwitchProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-label={labelOf(teamName)}
        aria-haspopup="dialog"
        className={styles.button}
        onClick={() => setOpen(true)}
      >
        <Label teamName={teamName} />
      </button>
      <Sheet open={open} onOpenChange={setOpen} title="팀 바꾸기">
        <TeamSwitchPanel teams={teams} currentTeamId={teamId} section={section} onDone={() => setOpen(false)} />
      </Sheet>
    </>
  );
}

/** PC: 위쪽 바 맨 왼쪽의 팀 바꾸기. 누르면 그 아래에 팝오버가 열린다 */
export function TeamSwitchPopoverButton({ teams, teamId, teamName, section }: TeamSwitchProps) {
  const [open, setOpen] = useState(false);
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger aria-label={labelOf(teamName)} className={styles.button}>
        <Label teamName={teamName} />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="start" sideOffset={4} className={styles.positioner}>
          <Popover.Popup aria-label="팀 바꾸기" data-testid="team-switch-popover" className={styles.popover}>
            <TeamSwitchPanel teams={teams} currentTeamId={teamId} section={section} onDone={() => setOpen(false)} />
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
