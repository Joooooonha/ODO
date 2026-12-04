import { useQuery } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { Check, Plus } from 'lucide-react';
import { NavLink } from '../app/NavLink';
import { navHref, type NavSection } from '../app/navigation';
import { useSession } from '../auth/session';
import { Button } from '../ui/Button';
import { GroupHeader } from '../ui/GroupHeader';
import { ListRow } from '../ui/ListRow';
import { LoadFailed } from '../ui/LoadFailed';
import { StatusChip } from '../ui/StatusChip';
import type { MyTeam } from './currentTeam';
import { myJoinRequestsQuery, useCancelJoinRequest } from './teamApi';
import styles from './team.module.css';

interface TeamSwitchPanelProps {
  teams: MyTeam[] | undefined;
  currentTeamId: number | null;
  /** 지금 있는 화면이 속한 내비게이션 항목. 팀을 바꾸면 그 항목의 새 팀 화면으로 간다 */
  section: NavSection | null;
  /** 팀을 골랐거나 "팀 만들기"를 눌러 카드를 닫을 때 */
  onDone: () => void;
}

/**
 * 팀 목록 카드의 내용: 내 팀 목록, 대기 중인 입장 요청, "팀 만들기".
 * 02_TeamSpace_spec.md 화면 섹션의 "팀 목록 카드", "지금 팀"
 */
export function TeamSwitchPanel({ teams, currentTeamId, section, onDone }: TeamSwitchPanelProps) {
  const router = useRouter();
  const signedIn = useSession((state) => state.status === 'authenticated');
  const requests = useQuery({ ...myJoinRequestsQuery, enabled: signedIn });
  const cancel = useCancelJoinRequest();

  function choose(teamId: number) {
    onDone();
    if (teamId === currentTeamId) return;
    // 최상위 화면이면 같은 탭의 새 팀 화면으로, 하위 화면이면 그 탭의 최상위 화면으로 간다
    void router.navigate({ href: navHref(section ?? 'team', teamId) });
  }

  return (
    <div className={styles.switchPanel}>
      {teams && (
        <div>
          {teams.map((team) => (
            <button
              key={team.id}
              type="button"
              className={styles.switchRow}
              aria-current={team.id === currentTeamId ? 'true' : undefined}
              onClick={() => choose(team.id)}
            >
              <span className={styles.switchName}>{team.name}</span>
              {team.myRole === 'LEADER' && <StatusChip>팀장</StatusChip>}
              {team.id === currentTeamId && (
                <Check data-testid="current-team-check" size={20} aria-hidden="true" className={styles.switchCheck} />
              )}
            </button>
          ))}
        </div>
      )}
      {requests.isError ? (
        <LoadFailed error={requests.error} onRetry={() => requests.refetch()} level={3} compact />
      ) : (
        requests.data &&
        requests.data.length > 0 && (
          <div className={styles.switchRequests}>
            <GroupHeader level={3}>대기 중인 입장 요청</GroupHeader>
            {requests.data.map((request) => (
              <ListRow
                key={request.requestId}
                title={request.teamName}
                trailing={
                  <Button
                    variant="secondary"
                    size="small"
                    aria-label={`${request.teamName} 입장 요청 취소`}
                    pending={cancel.isPending && cancel.variables === request.requestId}
                    onClick={() => cancel.mutate(request.requestId)}
                  >
                    취소
                  </Button>
                }
              />
            ))}
          </div>
        )
      )}
      <NavLink href="/teams/new" className={styles.switchRow} data-create="" onClick={onDone}>
        <Plus size={20} aria-hidden="true" />팀 만들기
      </NavLink>
    </div>
  );
}
