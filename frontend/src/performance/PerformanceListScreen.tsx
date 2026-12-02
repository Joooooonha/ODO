import { useQuery } from '@tanstack/react-query';
import { useParams } from '@tanstack/react-router';
import { useSession } from '../auth/session';
import { BottomAction } from '../ui/BottomAction';
import { ButtonLink } from '../ui/ButtonLink';
import { EmptyState } from '../ui/EmptyState';
import { ListRow } from '../ui/ListRow';
import { LoadFailed } from '../ui/LoadFailed';
import { Section } from '../ui/Section';
import { Skeleton, SkeletonBlock } from '../ui/Skeleton';
import { StatusChip } from '../ui/StatusChip';
import { useDelayedVisible } from '../ui/useDelayedVisible';
import { teamQuery } from '../team/teamApi';
import { performancesQuery } from './performanceApi';
import { PerformanceTile } from './PerformanceTile';
import styles from './performance.module.css';

/** 공연 목록. 06_Performance_spec.md 화면 섹션의 "공연 목록", "상태별 화면" */
export function PerformanceListScreen() {
  const signedIn = useSession((state) => state.status === 'authenticated');
  return (
    <section data-testid="screen-performances" className={styles.list}>
      <h1 className={styles.pageTitle}>공연</h1>
      {signedIn && <PerformanceListContent />}
    </section>
  );
}

function PerformanceListContent() {
  const teamId = Number(useParams({ strict: false }).teamId);
  const performances = useQuery(performancesQuery(teamId));
  const team = useQuery(teamQuery(teamId));
  const showSkeleton = useDelayedVisible(performances.isPending);
  const isLeader = team.data?.myRole === 'LEADER';
  const createAction = isLeader && (
    <BottomAction screen="gray">
      <ButtonLink variant="primary" href={`/teams/${teamId}/performances/new`}>
        공연 만들기
      </ButtonLink>
    </BottomAction>
  );

  if (performances.isError) return <LoadFailed error={performances.error} onRetry={() => performances.refetch()} />;
  if (!performances.data) {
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
      {/* 회색 바탕 화면이라 PC에서는 내용 맨 앞(맨 위 오른쪽)에 둔다 */}
      {createAction}
      {performances.data.length === 0 ? (
        <EmptyState title={isLeader ? '첫 공연을 만들어 보세요' : '공연 명단에 들어가면 여기에 보여요'} />
      ) : (
        performances.data.map((performance) => (
          <Section key={performance.id} label={performance.name}>
            <ListRow
              href={`/teams/${teamId}/performances/${performance.id}/videos`}
              leading={<PerformanceTile name={performance.name} />}
              title={performance.name}
              description={performance.description ?? '설명 없음'}
              trailing={<StatusChip>{performance.myRole === 'DIRECTOR' ? '디렉터' : '팀원'}</StatusChip>}
            />
          </Section>
        ))
      )}
    </>
  );
}
