import { useQuery } from '@tanstack/react-query';
import { CheckSquare, ChevronRight, Play } from 'lucide-react';
import { NavLink } from '../app/NavLink';
import { useSession } from '../auth/session';
import { NoTeamScreen } from '../team/NoTeamScreen';
import { myTeamsQuery } from '../team/currentTeam';
import { formatDeadline, formatElapsed, formatTimeRange } from '../time/format';
import { DateTile } from '../ui/DateTile';
import { LoadFailed } from '../ui/LoadFailed';
import { ListRow } from '../ui/ListRow';
import { Section } from '../ui/Section';
import { Skeleton, SkeletonBlock } from '../ui/Skeleton';
import { StatusChip } from '../ui/StatusChip';
import { useDelayedVisible } from '../ui/useDelayedVisible';
import { useNow } from '../ui/useNow';
import { homeQuery, type HomeData, type HomeNextSchedule, type HomePendingVote } from './homeApi';
import styles from './home.module.css';

/**
 * 첫 화면(/). 01_Home_spec.md 화면 섹션의 "화면별 구성", "상태별 화면", "여러 팀".
 * 속한 모든 팀의 다음 일정과 아직 하지 않은 일(참여 투표, 보지 않은 연습 영상)을 한곳에 모아 보여 준다.
 */
export function HomeScreen() {
  const signedIn = useSession((state) => state.status === 'authenticated');
  const teams = useQuery({ ...myTeamsQuery, enabled: signedIn });
  const hasTeams = teams.data ? teams.data.length > 0 : false;
  const home = useQuery({ ...homeQuery, enabled: signedIn && hasTeams });
  const showSkeleton = useDelayedVisible(teams.isPending || (hasTeams && home.isPending));

  let content;
  if (teams.data && teams.data.length === 0) {
    content = <NoTeamScreen />;
  } else if (teams.isError && !teams.data) {
    content = <LoadFailed error={teams.error} onRetry={() => teams.refetch()} />;
  } else if (home.isError && !home.data) {
    content = <LoadFailed error={home.error} onRetry={() => home.refetch()} />;
  } else if (!home.data) {
    content = showSkeleton ? <HomeSkeleton /> : null;
  } else {
    content = <HomeContent data={home.data} />;
  }

  return (
    <div data-testid="screen-home" className={styles.screen}>
      {content}
    </div>
  );
}

function HomeContent({ data }: { data: HomeData }) {
  const now = useNow();
  const count = data.pendingVotes.length + data.unwatchedVideos.length;
  return (
    <>
      <Section title="다음 일정">
        {data.nextSchedule ? (
          <NextSchedule schedule={data.nextSchedule} now={now} />
        ) : (
          <p className={styles.empty}>예정된 일정이 없어요</p>
        )}
      </Section>
      <Section title="아직 하지 않은 일" count={count > 0 ? count : undefined}>
        {count === 0 ? (
          <div className={styles.todoEmpty}>
            <p className={styles.todoEmptyTitle}>할 일을 다 했어요</p>
            <p className={styles.empty}>새로 할 일이 생기면 여기에 보여요</p>
          </div>
        ) : (
          <>
            {data.pendingVotes.map((vote) => (
              <VoteRow key={`vote-${vote.scheduleId}`} vote={vote} now={now} />
            ))}
            {data.unwatchedVideos.map((video) => (
              <ListRow
                key={`video-${video.videoId}`}
                href={`/teams/${video.teamId}/videos/${video.videoId}`}
                mainData={{ 'data-testid': 'todo', 'data-kind': 'video' }}
                kindIcon={Play}
                noChevron
                unread
                title={<span data-testid="todo-title">{video.title}</span>}
                description={
                  <span data-testid="todo-description">{`${video.teamName} · ${video.performanceName}`}</span>
                }
                trailing={<span data-testid="todo-trailing">{formatElapsed(video.uploadedAt, now)}</span>}
              />
            ))}
          </>
        )}
      </Section>
    </>
  );
}

function NextSchedule({ schedule, now }: { schedule: HomeNextSchedule; now: Date }) {
  const status = schedule.myStatus === 'REQUIRED' ? '필수' : '참여';
  return (
    <NavLink
      href={`/teams/${schedule.teamId}/schedules/${schedule.scheduleId}`}
      data-testid="next-schedule"
      className={styles.next}
    >
      <DateTile value={schedule.startAt} />
      <span className={styles.nextText}>
        <span className={styles.nextHead}>
          <span data-testid="next-team" className={styles.caption}>
            {schedule.teamName}
          </span>
          <span data-testid="next-status" data-tone="neutral">
            <StatusChip tone="neutral">{status}</StatusChip>
          </span>
        </span>
        <span data-testid="next-title" className={styles.nextTitle}>
          {schedule.title}
        </span>
        <span data-testid="next-time" className={styles.body}>
          {formatTimeRange(schedule.startAt, schedule.endAt, now)}
        </span>
        <span data-testid="next-place" className={styles.caption}>
          {schedule.practiceRoomName ?? '장소 미정'}
        </span>
      </span>
      <ChevronRight aria-hidden="true" size={20} className={styles.chevron} />
    </NavLink>
  );
}

function VoteRow({ vote, now }: { vote: HomePendingVote; now: Date }) {
  const deadline = formatDeadline(vote.voteDeadline, now);
  // "5시간 뒤 마감"은 두 줄("5시간 뒤" / "마감")로 쓴다. 지난 뒤의 "투표 마감됨"은 한 줄이다
  const split = deadline.text.endsWith(' 마감');
  const when = split ? deadline.text.slice(0, -' 마감'.length) : deadline.text;
  return (
    <ListRow
      href={`/teams/${vote.teamId}/schedules/${vote.scheduleId}`}
      mainData={{ 'data-testid': 'todo', 'data-kind': 'vote' }}
      kindIcon={CheckSquare}
      noChevron
      title={<span data-testid="todo-title">{`${vote.title} 참여 투표`}</span>}
      description={<span data-testid="todo-description">{vote.teamName}</span>}
      trailing={
        <span data-testid="todo-trailing">
          <span data-testid="deadline" data-urgent={String(deadline.urgent)} className={styles.deadline}>
            <span data-testid="deadline-when">{when}</span>
            {split && <span data-testid="deadline-label">마감</span>}
          </span>
        </span>
      }
    />
  );
}

function HomeSkeleton() {
  return (
    <Skeleton>
      <div className={styles.skeletonSection}>
        <SkeletonBlock width={80} height={20} />
        <div className={styles.skeletonRow}>
          <SkeletonBlock width={56} height={80} />
          <SkeletonBlock width="70%" height={80} />
        </div>
      </div>
      <div className={styles.skeletonSection}>
        <SkeletonBlock width={120} height={20} />
        {[0, 1, 2].map((index) => (
          <div key={index} className={styles.skeletonRow}>
            <SkeletonBlock width={40} height={40} />
            <SkeletonBlock width="70%" height={40} />
          </div>
        ))}
      </div>
    </Skeleton>
  );
}
