import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams, useRouter } from '@tanstack/react-router';
import { useState } from 'react';
import { errorMessage } from '../api/errorMessage';
import { ApiError } from '../api/http';
import { useSession } from '../auth/session';
import { formatWon } from '../schedule/scheduleText';
import { practiceRoomsQuery, teamQuery } from '../team/teamApi';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { InfoRow } from '../ui/InfoRow';
import { LoadFailed } from '../ui/LoadFailed';
import { Missing } from '../ui/Missing';
import { MoreMenu } from '../ui/MoreMenu';
import { ScreenHeader } from '../ui/ScreenHeader';
import { Section } from '../ui/Section';
import { Skeleton, SkeletonBlock } from '../ui/Skeleton';
import { showToast } from '../ui/toast';
import { useDelayedVisible } from '../ui/useDelayedVisible';
import { deleteRoom, roomKey, roomQuery, type RoomDetail } from './roomApi';
import styles from './room.module.css';

/** 연습실 상세. 03_Schedule_spec.md 화면 섹션의 "연습실 상세", "상태별 화면" */
export function RoomDetailScreen() {
  const signedIn = useSession((state) => state.status === 'authenticated');
  const { teamId, roomId } = useParams({ strict: false });
  return (
    <section data-testid="screen-practice-room-detail">
      {signedIn && <DetailContent teamId={Number(teamId)} roomId={Number(roomId)} />}
    </section>
  );
}

function DetailContent({ teamId, roomId }: { teamId: number; roomId: number }) {
  const query = useQuery(roomQuery(roomId));
  const team = useQuery(teamQuery(teamId));
  const showSkeleton = useDelayedVisible(query.isPending || team.isPending);
  const listHref = `/teams/${teamId}/practice-rooms`;
  const back = { label: '연습실 목록으로', href: listHref };

  if (query.isError && !query.data) {
    return (
      <>
        <ScreenHeader fallback={listHref} />
        {query.error instanceof ApiError && query.error.status === 404 ? (
          <Missing title="찾을 수 없는 연습실이에요" back={back} />
        ) : (
          <LoadFailed error={query.error} onRetry={() => query.refetch()} />
        )}
      </>
    );
  }
  if (query.data && query.data.teamId !== teamId) {
    return (
      <>
        <ScreenHeader fallback={listHref} />
        <Missing title="찾을 수 없는 연습실이에요" back={back} />
      </>
    );
  }
  if (query.data && !team.isPending) {
    return <Loaded teamId={teamId} room={query.data} isLeader={team.data?.myRole === 'LEADER'} />;
  }
  return (
    <>
      <ScreenHeader fallback={listHref} />
      {showSkeleton && (
        <Skeleton>
          <SkeletonBlock width="60%" height={28} />
          <Section label="불러오는 중">
            <SkeletonBlock height={44} />
            <SkeletonBlock height={44} />
          </Section>
        </Skeleton>
      )}
    </>
  );
}

function Loaded({ teamId, room, isLeader }: { teamId: number; room: RoomDetail; isLeader: boolean }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const listHref = `/teams/${teamId}/practice-rooms`;
  // 보여 줄 값이 하나도 없으면 빈 묶음을 그리지 않는다
  const hasInfo = Boolean(room.address || room.password || room.rentalFee !== null || room.memo);

  function openMap() {
    if (!room.address) return;
    window.open(`https://map.naver.com/p/search/${encodeURIComponent(room.address)}`, '_blank', 'noopener');
  }

  async function copyPassword() {
    if (!room.password) return;
    try {
      await navigator.clipboard.writeText(room.password);
      showToast('비밀번호를 복사했어요');
    } catch {
      showToast('복사하지 못했어요. 비밀번호를 직접 복사해 주세요');
    }
  }

  async function remove() {
    setDeleting(true);
    try {
      await deleteRoom(room.id);
    } catch (error) {
      // 이미 지워졌으면(404) 지운 것으로 본다
      if (!(error instanceof ApiError && error.status === 404)) {
        setDeleting(false);
        setConfirming(false);
        showToast(errorMessage(error));
        return;
      }
    }
    void queryClient.invalidateQueries({ queryKey: practiceRoomsQuery(teamId).queryKey });
    // 이 연습실을 쓴 일정의 상세는 "목록에서 삭제된 연습실"로 바뀐다
    void queryClient.invalidateQueries({ queryKey: ['schedules'] });
    await router.navigate({ href: listHref, replace: true });
    queryClient.removeQueries({ queryKey: roomKey(room.id) });
    showToast('연습실을 삭제했어요');
  }

  const menu = isLeader && (
    <MoreMenu
      items={[
        {
          label: '수정',
          onSelect: () => void router.navigate({ href: `/teams/${teamId}/practice-rooms/${room.id}/edit` }),
        },
        { label: '삭제', danger: true, onSelect: () => setConfirming(true) },
      ]}
    />
  );

  return (
    <>
      <ScreenHeader fallback={listHref} action={menu || undefined} />
      <div className={styles.detailHead}>
        <h1 className={styles.detailTitle}>{room.name}</h1>
      </div>
      {hasInfo && (
        <Section label="정보">
          {room.address && (
            <InfoRow label="주소" value={room.address} action={{ label: '지도에서 열기', onClick: openMap }} />
          )}
          {room.password && (
            <InfoRow
              label="비밀번호"
              value={room.password}
              action={{ label: '복사', onClick: () => void copyPassword() }}
            />
          )}
          {room.rentalFee !== null && <InfoRow label="대관비" value={formatWon(room.rentalFee)} />}
          {room.memo && <InfoRow label="메모" value={room.memo} multiline />}
        </Section>
      )}
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="이 연습실을 삭제할까요?"
        description="목록과 새 일정에서 사라져요. 이 연습실을 쓴 일정에서는 계속 보여요"
        confirmLabel="삭제"
        pending={deleting}
        onConfirm={remove}
      />
    </>
  );
}
