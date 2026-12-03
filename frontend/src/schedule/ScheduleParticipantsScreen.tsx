import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams } from '@tanstack/react-router';
import { useState } from 'react';
import { ApiError } from '../api/http';
import { useSession } from '../auth/session';
import { memberLabel, teamQuery } from '../team/teamApi';
import { Avatar } from '../ui/Avatar';
import { ListRow } from '../ui/ListRow';
import { LoadFailed } from '../ui/LoadFailed';
import { Missing } from '../ui/Missing';
import { ScreenHeader } from '../ui/ScreenHeader';
import { Section } from '../ui/Section';
import { Skeleton, SkeletonBlock } from '../ui/Skeleton';
import { useDelayedVisible } from '../ui/useDelayedVisible';
import { ParticipantSheet } from './ParticipantSheet';
import { participantsQuery, scheduleQuery, type Participant, type ScheduleDetail } from './scheduleApi';
import styles from './participants.module.css';

/** 참여자 목록. 03_Schedule_spec.md 화면 섹션의 "참여자 목록", "상태별 화면" */
export function ScheduleParticipantsScreen() {
  const signedIn = useSession((state) => state.status === 'authenticated');
  const { teamId, scheduleId } = useParams({ strict: false });
  return (
    <section data-testid="screen-schedule-participants">
      <ScreenHeader title="참여자" fallback={`/teams/${teamId}/schedules/${scheduleId}`} />
      {signedIn && <Content teamId={Number(teamId)} scheduleId={Number(scheduleId)} />}
    </section>
  );
}

/** 묶음의 순서와 이름. 투표 일정은 마감 뒤 "투표 전"이 "투표 안 함"이 된다 */
function groupsOf(schedule: ScheduleDetail, participants: Participant[]) {
  const groups: { title: string; members: Participant[] }[] = schedule.votingEnabled
    ? [
        { title: '필수', members: participants.filter((item) => item.status === 'REQUIRED') },
        { title: '참여', members: participants.filter((item) => item.status === 'OPTIONAL' && item.vote === 'YES') },
        {
          title: schedule.votingClosed ? '투표 안 함' : '투표 전',
          members: participants.filter((item) => item.status === 'OPTIONAL' && item.vote === null),
        },
        { title: '불참', members: participants.filter((item) => item.status === 'OPTIONAL' && item.vote === 'NO') },
      ]
    : [
        { title: '필수', members: participants.filter((item) => item.status === 'REQUIRED') },
        { title: '제외', members: participants.filter((item) => item.status === 'EXCLUDED') },
      ];
  return groups.filter((group) => group.members.length > 0);
}

function Content({ teamId, scheduleId }: { teamId: number; scheduleId: number }) {
  const schedule = useQuery(scheduleQuery(scheduleId));
  const participants = useQuery(participantsQuery(scheduleId));
  const team = useQuery(teamQuery(teamId));
  const showSkeleton = useDelayedVisible(schedule.isPending || participants.isPending || team.isPending);
  const [target, setTarget] = useState<Participant | null>(null);
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const back = { label: '일정 목록으로', href: `/teams/${teamId}/schedules` };
  const missing = <Missing title="찾을 수 없는 일정이에요" back={back} />;
  const notFound = (error: unknown) => error instanceof ApiError && error.status === 404;

  if (schedule.isError && !schedule.data) {
    return notFound(schedule.error) ? (
      missing
    ) : (
      <LoadFailed error={schedule.error} onRetry={() => schedule.refetch()} />
    );
  }
  if (participants.isError && !participants.data) {
    return notFound(participants.error) ? (
      missing
    ) : (
      <LoadFailed error={participants.error} onRetry={() => participants.refetch()} />
    );
  }
  if (team.isError && !team.data) return <LoadFailed error={team.error} onRetry={() => team.refetch()} />;
  if (!schedule.data || !participants.data || !team.data) {
    return (
      showSkeleton && (
        <Skeleton>
          {[0, 1].map((index) => (
            <Section key={index} label="불러오는 중">
              <SkeletonBlock height={48} />
            </Section>
          ))}
        </Skeleton>
      )
    );
  }
  if (schedule.data.teamId !== teamId) return missing;

  const canEdit = team.data.myRole === 'LEADER' && schedule.data.status !== 'DONE';
  return (
    <>
      {groupsOf(schedule.data, participants.data).map((group) => (
        <Section key={group.title} title={group.title} count={group.members.length}>
          {group.members.map((member) => (
            <ListRow
              key={member.accountId}
              leading={<Avatar name={member.name} />}
              title={<span className={styles.name}>{memberLabel(member)}</span>}
              mainData={{ 'data-testid': 'participant' }}
              chevron={canEdit}
              onClick={
                canEdit
                  ? () => {
                      setTarget(member);
                      setOpen(true);
                    }
                  : undefined
              }
            />
          ))}
        </Section>
      ))}
      {target && (
        <ParticipantSheet
          key={target.accountId}
          scheduleId={scheduleId}
          teamId={teamId}
          votingEnabled={schedule.data.votingEnabled}
          participant={target}
          open={open}
          onOpenChange={setOpen}
          onOpenChangeComplete={(isOpen) => {
            if (!isOpen) setTarget(null);
          }}
          onStale={() => void queryClient.invalidateQueries({ queryKey: participantsQuery(scheduleId).queryKey })}
        />
      )}
    </>
  );
}
