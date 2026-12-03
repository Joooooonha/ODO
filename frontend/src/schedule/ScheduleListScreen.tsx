import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useParams } from '@tanstack/react-router';
import { useState } from 'react';
import { NavLink } from '../app/NavLink';
import { useSession } from '../auth/session';
import { teamQuery } from '../team/teamApi';
import { formatDeadline, formatTimeRange } from '../time/format';
import { BottomAction } from '../ui/BottomAction';
import { ButtonLink } from '../ui/ButtonLink';
import { DateTile } from '../ui/DateTile';
import { EmptyState } from '../ui/EmptyState';
import { LoadFailed } from '../ui/LoadFailed';
import { LoadMore } from '../ui/LoadMore';
import { Section } from '../ui/Section';
import { Skeleton, SkeletonBlock } from '../ui/Skeleton';
import { StatusChip } from '../ui/StatusChip';
import { StateTabs } from '../ui/Tabs';
import { useDelayedVisible } from '../ui/useDelayedVisible';
import { useNow } from '../ui/useNow';
import { schedulesQuery, type ScheduleItem, type ScheduleTab } from './scheduleApi';
import { formatHeadcount, myStatusChip } from './scheduleText';
import styles from './schedule.module.css';

const TAB_ITEMS = [
  { value: 'UPCOMING', label: '예정' },
  { value: 'DONE', label: '완료' },
] as const;

const tabKey = (teamId: number) => `odo.scheduleTab.${teamId}`;

/** 상세에 갔다 돌아와도 고르던 탭을 보여 주려고 이 탭 동안만 기억한다 */
function savedTab(teamId: number): ScheduleTab {
  try {
    return sessionStorage.getItem(tabKey(teamId)) === 'DONE' ? 'DONE' : 'UPCOMING';
  } catch {
    return 'UPCOMING';
  }
}

/** 일정 목록. 03_Schedule_spec.md 화면 섹션의 "일정 목록", "상태별 화면" */
export function ScheduleListScreen() {
  const signedIn = useSession((state) => state.status === 'authenticated');
  const teamId = Number(useParams({ strict: false }).teamId);
  return (
    <section data-testid="screen-schedules" className={styles.list}>
      {signedIn && <ListContent teamId={teamId} />}
    </section>
  );
}

function ListContent({ teamId }: { teamId: number }) {
  const [tab, setTab] = useState<ScheduleTab>(() => savedTab(teamId));
  const team = useQuery(teamQuery(teamId));
  const isLeader = team.data?.myRole === 'LEADER';

  function changeTab(next: ScheduleTab) {
    setTab(next);
    try {
      sessionStorage.setItem(tabKey(teamId), next);
    } catch {
      // 저장소를 쓸 수 없으면 기억하지 않는다
    }
  }

  return (
    <>
      <div className={styles.head}>
        <h1 className={styles.pageTitle}>일정</h1>
        <ButtonLink variant="text" size="small" href={`/teams/${teamId}/practice-rooms`}>
          연습실
        </ButtonLink>
      </div>
      <StateTabs label="일정 구분" value={tab} onValueChange={changeTab} items={TAB_ITEMS} />
      <ListBody teamId={teamId} tab={tab} isLeader={isLeader} />
      {isLeader && (
        <BottomAction screen="gray">
          <ButtonLink variant="primary" href={`/teams/${teamId}/schedules/new`}>
            일정 만들기
          </ButtonLink>
        </BottomAction>
      )}
    </>
  );
}

function ListBody({ teamId, tab, isLeader }: { teamId: number; tab: ScheduleTab; isLeader: boolean }) {
  const query = useInfiniteQuery(schedulesQuery(teamId, tab));
  const showSkeleton = useDelayedVisible(query.isPending);
  const now = useNow();

  if (query.isError && !query.data) return <LoadFailed error={query.error} onRetry={() => query.refetch()} />;
  if (!query.data) {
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

  const items = query.data.pages.flatMap((page) => page.items);
  if (items.length === 0) {
    if (tab === 'DONE') return <EmptyState title="끝난 일정이 아직 없어요" />;
    return isLeader ? (
      <EmptyState title="다음 연습 일정을 만들어 보세요" />
    ) : (
      <EmptyState title="팀장이 일정을 만들면 여기에 보여요" />
    );
  }

  return (
    <>
      <div className={styles.cards}>
        {items.map((item) => (
          <ScheduleCard key={item.id} teamId={teamId} item={item} now={now} />
        ))}
      </div>
      <LoadMore
        hasNextPage={query.hasNextPage}
        isFetchNextPageError={query.isFetchNextPageError}
        isFetchingNextPage={query.isFetchingNextPage}
        fetchNextPage={query.fetchNextPage}
      />
    </>
  );
}

function ScheduleCard({ teamId, item, now }: { teamId: number; item: ScheduleItem; now: Date }) {
  const chip = myStatusChip(item, now);
  const deadline = item.votingEnabled && item.voteDeadline ? formatDeadline(item.voteDeadline, now) : null;
  const showVote = deadline !== null && !deadline.closed;
  return (
    <div data-tone="white" className={styles.card}>
      <NavLink
        href={`/teams/${teamId}/schedules/${item.id}`}
        data-testid="schedule"
        data-id={item.id}
        className={styles.cardLink}
      >
        <DateTile value={item.startAt} size="small" />
        <span className={styles.cardText}>
          <span data-testid="schedule-title" className={styles.cardTitle}>
            {item.title}
          </span>
          <span data-testid="schedule-meta" className={styles.cardMeta}>
            {`${formatTimeRange(item.startAt, item.endAt, now)} · ${item.practiceRoomName ?? '장소 미정'}`}
          </span>
          {showVote && (
            <span data-testid="schedule-vote" className={styles.cardMeta}>
              <span data-testid="schedule-deadline" data-urgent={deadline.urgent} className={styles.deadline}>
                {deadline.text}
              </span>
              {` · ${formatHeadcount(item.confirmedCount, item.capacity)}`}
            </span>
          )}
        </span>
        {chip && (
          <span data-testid="schedule-status" data-tone={chip.tone}>
            <StatusChip tone={chip.tone}>{chip.text}</StatusChip>
          </span>
        )}
      </NavLink>
    </div>
  );
}
