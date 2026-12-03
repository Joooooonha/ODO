import { useQuery } from '@tanstack/react-query';
import { useParams } from '@tanstack/react-router';
import { useSession } from '../auth/session';
import { formatWon } from '../schedule/scheduleText';
import { practiceRoomsQuery, teamQuery, type PracticeRoomItem } from '../team/teamApi';
import { BottomAction } from '../ui/BottomAction';
import { ButtonLink } from '../ui/ButtonLink';
import { EmptyState } from '../ui/EmptyState';
import { ListRow } from '../ui/ListRow';
import { LoadFailed } from '../ui/LoadFailed';
import { ScreenHeader } from '../ui/ScreenHeader';
import { Section } from '../ui/Section';
import { Skeleton, SkeletonBlock } from '../ui/Skeleton';
import { StatusChip } from '../ui/StatusChip';
import { useDelayedVisible } from '../ui/useDelayedVisible';
import styles from './room.module.css';

/** 연습실 목록. 03_Schedule_spec.md 화면 섹션의 "연습실 목록", "상태별 화면" */
export function RoomListScreen() {
  const signedIn = useSession((state) => state.status === 'authenticated');
  const teamId = Number(useParams({ strict: false }).teamId);
  return (
    <section data-testid="screen-practice-rooms" className={styles.list}>
      <ScreenHeader title="연습실" fallback={`/teams/${teamId}`} />
      {signedIn && <ListContent teamId={teamId} />}
    </section>
  );
}

function ListContent({ teamId }: { teamId: number }) {
  const rooms = useQuery(practiceRoomsQuery(teamId));
  const team = useQuery(teamQuery(teamId));
  const showSkeleton = useDelayedVisible(rooms.isPending || team.isPending);
  const isLeader = team.data?.myRole === 'LEADER';

  if (rooms.isError && !rooms.data) return <LoadFailed error={rooms.error} onRetry={() => rooms.refetch()} />;
  if (!rooms.data || (team.isPending && !team.data)) {
    return (
      showSkeleton && (
        <Skeleton>
          {[0, 1, 2].map((index) => (
            <Section key={index} label="불러오는 중">
              <SkeletonBlock height={48} />
            </Section>
          ))}
        </Skeleton>
      )
    );
  }

  return (
    <>
      {rooms.data.length === 0 ? (
        isLeader ? (
          <EmptyState title="자주 쓰는 연습실을 등록해 보세요" />
        ) : (
          <EmptyState title="팀장이 연습실을 등록하면 여기에 보여요" />
        )
      ) : (
        rooms.data.map((room) => <RoomCard key={room.id} teamId={teamId} room={room} />)
      )}
      {isLeader && (
        <BottomAction screen="gray">
          <ButtonLink variant="primary" href={`/teams/${teamId}/practice-rooms/new`}>
            연습실 등록
          </ButtonLink>
        </BottomAction>
      )}
    </>
  );
}

function RoomCard({ teamId, room }: { teamId: number; room: PracticeRoomItem }) {
  return (
    <Section label={room.name}>
      <ListRow
        href={`/teams/${teamId}/practice-rooms/${room.id}`}
        mainData={{ 'data-testid': 'practice-room' }}
        title={<span className={styles.roomName}>{room.name}</span>}
        description={room.address ?? '주소 없음'}
        trailing={room.rentalFee === null ? undefined : <StatusChip>{formatWon(room.rentalFee)}</StatusChip>}
      />
    </Section>
  );
}
