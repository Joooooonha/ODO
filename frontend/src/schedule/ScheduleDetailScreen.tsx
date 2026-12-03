import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams, useRouter } from '@tanstack/react-router';
import { useState } from 'react';
import { ApiError } from '../api/http';
import { errorMessage } from '../api/errorMessage';
import { useSession } from '../auth/session';
import { teamQuery } from '../team/teamApi';
import { formatDuration, formatScheduleDate, formatTimeRange } from '../time/format';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { InfoRow } from '../ui/InfoRow';
import { ListRow } from '../ui/ListRow';
import { LoadFailed } from '../ui/LoadFailed';
import { Missing } from '../ui/Missing';
import { MoreMenu } from '../ui/MoreMenu';
import { ScreenHeader } from '../ui/ScreenHeader';
import { Section } from '../ui/Section';
import { Skeleton, SkeletonBlock } from '../ui/Skeleton';
import { StatusChip } from '../ui/StatusChip';
import { showToast } from '../ui/toast';
import { useDelayedVisible } from '../ui/useDelayedVisible';
import { deleteSchedule, scheduleKey, scheduleQuery, schedulesKey, type ScheduleDetail } from './scheduleApi';
import { formatWon } from './scheduleText';
import { ScheduleVote } from './ScheduleVote';
import styles from './schedule.module.css';

/** 일정 상세. 03_Schedule_spec.md 화면 섹션의 "일정 상세", "상태별 화면" */
export function ScheduleDetailScreen() {
  const signedIn = useSession((state) => state.status === 'authenticated');
  const { teamId, scheduleId } = useParams({ strict: false });
  return (
    <section data-testid="screen-schedule-detail" className={styles.detail}>
      {signedIn && <DetailContent teamId={Number(teamId)} scheduleId={Number(scheduleId)} />}
    </section>
  );
}

function DetailContent({ teamId, scheduleId }: { teamId: number; scheduleId: number }) {
  const query = useQuery(scheduleQuery(scheduleId));
  const team = useQuery(teamQuery(teamId));
  const showSkeleton = useDelayedVisible(query.isPending || (!!query.data && team.isPending));
  const back = { label: '일정 목록으로', href: `/teams/${teamId}/schedules` };

  if (query.isError && !query.data) {
    return (
      <>
        <ScreenHeader fallback={back.href} />
        {query.error instanceof ApiError && query.error.status === 404 ? (
          <Missing title="찾을 수 없는 일정이에요" back={back} />
        ) : (
          <LoadFailed error={query.error} onRetry={() => query.refetch()} />
        )}
      </>
    );
  }
  if (query.data && query.data.teamId !== teamId) {
    return (
      <>
        <ScreenHeader fallback={back.href} />
        <Missing title="찾을 수 없는 일정이에요" back={back} />
      </>
    );
  }
  if (query.data && !team.isPending) {
    return (
      <Loaded
        teamId={teamId}
        schedule={query.data}
        teamName={team.data?.name ?? null}
        isLeader={team.data?.myRole === 'LEADER'}
      />
    );
  }
  return (
    <>
      <ScreenHeader fallback={back.href} />
      {showSkeleton && (
        <Skeleton>
          <SkeletonBlock width="40%" />
          <SkeletonBlock width="70%" height={28} />
          <Section label="불러오는 중">
            <SkeletonBlock height={44} />
            <SkeletonBlock height={44} />
          </Section>
          <Section label="불러오는 중">
            <SkeletonBlock height={44} />
          </Section>
        </Skeleton>
      )}
    </>
  );
}

function Loaded({
  teamId,
  schedule,
  teamName,
  isLeader,
}: {
  teamId: number;
  schedule: ScheduleDetail;
  teamName: string | null;
  isLeader: boolean;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const listHref = `/teams/${teamId}/schedules`;

  async function remove() {
    setDeleting(true);
    try {
      await deleteSchedule(schedule.id);
    } catch (error) {
      // 이미 지워졌으면(404) 지운 것으로 본다
      if (!(error instanceof ApiError && error.status === 404)) {
        setDeleting(false);
        setConfirming(false);
        showToast(errorMessage(error));
        return;
      }
    }
    void queryClient.invalidateQueries({ queryKey: schedulesKey(teamId) });
    void queryClient.invalidateQueries({ queryKey: ['home'] });
    await router.navigate({ href: listHref, replace: true });
    queryClient.removeQueries({ queryKey: scheduleKey(schedule.id) });
    showToast('일정을 삭제했어요');
  }

  const menu = isLeader && (
    <MoreMenu
      items={[
        ...(schedule.status === 'DONE'
          ? []
          : [
              {
                label: '수정',
                onSelect: () => void router.navigate({ href: `/teams/${teamId}/schedules/${schedule.id}/edit` }),
              },
            ]),
        { label: '삭제', danger: true, onSelect: () => setConfirming(true) },
      ]}
    />
  );

  const showVote = schedule.votingEnabled && schedule.myStatus === 'OPTIONAL';
  return (
    <>
      <ScreenHeader fallback={listHref} action={menu || undefined} />
      <div className={styles.detailHead}>
        <p data-testid="schedule-head-meta" className={styles.headMeta}>
          {[teamName, formatScheduleDate(schedule.startAt)].filter(Boolean).join(' · ')}
        </p>
        <h1 className={styles.detailTitle}>{schedule.title}</h1>
        {schedule.myStatus !== 'OPTIONAL' && (
          <span data-testid="role-chip">
            <StatusChip>{schedule.myStatus === 'REQUIRED' ? '필수 참여' : '제외됨'}</StatusChip>
          </span>
        )}
      </div>
      <div>
        {showVote && <ScheduleVote schedule={schedule} />}
        <InfoSection schedule={schedule} />
        <Section title="참여자">
          <ListRow
            href={`${listHref}/${schedule.id}/participants`}
            mainData={{ 'data-testid': 'participants-row' }}
            title={
              schedule.votingEnabled
                ? `필수 ${schedule.requiredCount}명 · 투표로 참여 ${schedule.confirmedCount}명`
                : `필수 ${schedule.requiredCount}명`
            }
          />
        </Section>
      </div>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="이 일정을 삭제할까요?"
        description="참여자에게 삭제 알림이 가고, 되돌릴 수 없어요"
        confirmLabel="삭제"
        pending={deleting}
        onConfirm={remove}
      />
    </>
  );
}

function InfoSection({ schedule }: { schedule: ScheduleDetail }) {
  const room = schedule.practiceRoom;

  function openMap() {
    if (!room?.address) return;
    window.open(`https://map.kakao.com/link/search/${encodeURIComponent(room.address)}`, '_blank', 'noopener');
  }

  async function copyPassword() {
    if (!room?.password) return;
    try {
      await navigator.clipboard.writeText(room.password);
      showToast('비밀번호를 복사했어요');
    } catch {
      showToast('복사하지 못했어요. 비밀번호를 직접 복사해 주세요');
    }
  }

  return (
    <Section label="정보">
      <InfoRow
        label="시간"
        value={`${formatTimeRange(schedule.startAt, schedule.endAt)} · ${formatDuration(schedule.durationMinutes)}`}
      />
      <InfoRow
        label="장소"
        value={
          room ? (
            <span className={styles.place}>
              <span>{room.rentalFee === null ? room.name : `${room.name} · ${formatWon(room.rentalFee)}`}</span>
              {room.deleted && <span className={styles.placeNote}>목록에서 삭제된 연습실</span>}
              {room.address && (
                <span data-testid="place-address" className={styles.placeAddress}>
                  {room.address}
                </span>
              )}
            </span>
          ) : (
            '장소 미정'
          )
        }
        action={room?.address ? { label: '지도에서 열기', onClick: openMap } : undefined}
      />
      {room?.password && (
        <InfoRow
          label="비밀번호"
          value={room.password}
          action={{ label: '복사', onClick: () => void copyPassword() }}
        />
      )}
      {schedule.memo && <InfoRow label="메모" value={schedule.memo} multiline />}
      {room?.memo && <InfoRow label="연습실 메모" value={room.memo} multiline />}
    </Section>
  );
}
