import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams } from '@tanstack/react-router';
import { useState } from 'react';
import { errorMessage } from '../api/errorMessage';
import { ApiError } from '../api/http';
import { useSession } from '../auth/session';
import { membersQuery, memberLabel, teamQuery } from '../team/teamApi';
import { Avatar } from '../ui/Avatar';
import { BottomAction } from '../ui/BottomAction';
import { Button } from '../ui/Button';
import { ButtonLink } from '../ui/ButtonLink';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { ListRow } from '../ui/ListRow';
import { LoadFailed } from '../ui/LoadFailed';
import { Section } from '../ui/Section';
import { Skeleton, SkeletonBlock } from '../ui/Skeleton';
import { StatusChip } from '../ui/StatusChip';
import { showToast } from '../ui/toast';
import { useDelayedVisible } from '../ui/useDelayedVisible';
import { designateDirector, rosterQuery, type RosterMember } from './performanceApi';
import styles from './performance.module.css';

/** 명단 탭. 06_Performance_spec.md 화면 섹션의 "명단 탭", "상태별 화면" */
export function MembersTab() {
  const signedIn = useSession((state) => state.status === 'authenticated');
  return (
    <section data-testid="screen-performance-members" className={styles.tabBody}>
      {signedIn && <MembersContent />}
    </section>
  );
}

function MembersContent() {
  const { teamId: teamIdText, performanceId: performanceIdText } = useParams({ strict: false });
  const teamId = Number(teamIdText);
  const performanceId = Number(performanceIdText);
  const queryClient = useQueryClient();
  const roster = useQuery(rosterQuery(performanceId));
  const team = useQuery(teamQuery(teamId));
  // 팀장 칩은 팀원 목록의 역할로 안다(공연 명단에는 팀장 표시가 없다). 못 불러오면 칩만 빠진다
  const teamMembers = useQuery(membersQuery(teamId));
  const showSkeleton = useDelayedVisible(roster.isPending);
  const isLeader = team.data?.myRole === 'LEADER';
  const leaderIds = new Set(teamMembers.data?.filter((member) => member.role === 'LEADER').map((m) => m.accountId));
  const [designating, setDesignating] = useState<RosterMember | null>(null);

  const designate = useMutation({
    mutationFn: (member: RosterMember) => designateDirector(performanceId, member.accountId),
    onSuccess: (_, member) => {
      queryClient.setQueryData<RosterMember[]>(rosterQuery(performanceId).queryKey, (list) =>
        list?.map((item) => (item.accountId === member.accountId ? { ...item, role: 'DIRECTOR' } : item)),
      );
      showToast('디렉터로 지정했어요');
    },
    onError: (error) => {
      const code = error instanceof ApiError ? error.code : null;
      if (code === 'PERFORMANCE_MEMBER_NOT_FOUND') {
        showToast('명단이 바뀌었어요');
      } else if (code === 'NOT_TEAM_LEADER') {
        showToast('이 일을 할 권한이 없어요');
        void queryClient.invalidateQueries({ queryKey: teamQuery(teamId).queryKey });
      } else {
        showToast(errorMessage(error));
      }
    },
    onSettled: (_, error) => {
      setDesignating(null);
      if (error) void queryClient.invalidateQueries({ queryKey: rosterQuery(performanceId).queryKey });
    },
  });

  if (roster.isError) return <LoadFailed error={roster.error} onRetry={() => roster.refetch()} />;
  if (!roster.data) {
    return (
      showSkeleton && (
        <Skeleton>
          {[0, 1].map((index) => (
            <Section key={index} label="불러오는 중">
              <SkeletonBlock height={44} />
            </Section>
          ))}
        </Skeleton>
      )
    );
  }

  const directors = roster.data.filter((member) => member.role === 'DIRECTOR');
  const members = roster.data.filter((member) => member.role === 'MEMBER');
  const row = (member: RosterMember, withDesignate: boolean) => (
    <ListRow
      key={member.accountId}
      leading={<Avatar name={member.name} />}
      title={memberLabel(member)}
      trailing={
        <span className={styles.rowTrailing}>
          {leaderIds.has(member.accountId) && <StatusChip>팀장</StatusChip>}
          {withDesignate && (
            <Button variant="text" aria-label={`${member.name} 디렉터로 지정`} onClick={() => setDesignating(member)}>
              디렉터로 지정
            </Button>
          )}
        </span>
      }
    />
  );

  return (
    <>
      {isLeader && (
        <BottomAction screen="gray">
          <ButtonLink variant="primary" href={`/teams/${teamId}/performances/${performanceId}/members/add`}>
            명단에 추가
          </ButtonLink>
        </BottomAction>
      )}
      <Section title="디렉터" count={directors.length}>
        {directors.map((member) => row(member, false))}
      </Section>
      {members.length > 0 && (
        <Section title="팀원" count={members.length}>
          {members.map((member) => row(member, isLeader))}
        </Section>
      )}
      <ConfirmDialog
        open={designating !== null}
        onOpenChange={(open) => !open && setDesignating(null)}
        title={`${designating?.name ?? ''}님을 디렉터로 지정할까요?`}
        description="디렉터는 곡을 만들고 연습 영상을 올릴 수 있어요. 1차에는 지정을 해제할 수 없어요"
        confirmLabel="지정"
        pending={designate.isPending}
        onConfirm={() => designating && designate.mutate(designating)}
      />
    </>
  );
}
