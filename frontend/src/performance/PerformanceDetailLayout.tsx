import { useQuery } from '@tanstack/react-query';
import { Outlet, useParams } from '@tanstack/react-router';
import { useState } from 'react';
import { ApiError } from '../api/http';
import { useSession } from '../auth/session';
import { teamQuery } from '../team/teamApi';
import { LoadFailed } from '../ui/LoadFailed';
import { Missing } from '../ui/Missing';
import { MoreMenu } from '../ui/MoreMenu';
import { ScreenHeader } from '../ui/ScreenHeader';
import { Skeleton, SkeletonBlock } from '../ui/Skeleton';
import { LinkTabs } from '../ui/Tabs';
import { useDelayedVisible } from '../ui/useDelayedVisible';
import { EditPerformanceSheet } from './EditPerformanceSheet';
import { performanceQuery } from './performanceApi';
import styles from './performance.module.css';

/**
 * 공연 상세의 틀: 상단 바(뒤로, 공연 이름, 팀장에게 더 보기)와 탭(영상, 곡, 명단). 탭 안의 내용은 각 탭의 화면이 채운다.
 * 06_Performance_spec.md 화면 섹션의 "공연 상세", "상태별 화면"
 */
export function PerformanceDetailLayout() {
  const signedIn = useSession((state) => state.status === 'authenticated');
  const { teamId: teamIdText, performanceId: performanceIdText } = useParams({ strict: false });
  const teamId = Number(teamIdText);
  const performanceId = Number(performanceIdText);
  const performance = useQuery({ ...performanceQuery(performanceId), enabled: signedIn });
  const team = useQuery({ ...teamQuery(teamId), enabled: signedIn });
  const [editing, setEditing] = useState(false);
  const showSkeleton = useDelayedVisible(performance.isPending);

  const listHref = `/teams/${teamId}/performances`;
  const data = performance.data;
  // 주소의 팀과 공연의 팀이 다르면 없는 공연으로 본다(02_TeamSpace_spec.md "지금 팀")
  const missing =
    (performance.error instanceof ApiError && performance.error.code === 'PERFORMANCE_NOT_FOUND') ||
    (data !== undefined && data.teamId !== teamId);
  const isLeader = team.data?.myRole === 'LEADER';
  const base = `${listHref}/${performanceId}`;

  let body;
  if (missing) {
    body = <Missing title="찾을 수 없는 공연이에요" back={{ label: '공연 목록으로', href: listHref }} />;
  } else if (performance.isError) {
    body = <LoadFailed error={performance.error} onRetry={() => performance.refetch()} />;
  } else {
    // 탭 안의 화면은 공연 상세를 기다리지 않고 그린다(각 탭이 자기 데이터를 불러온다). 탭 줄은 공연 이름과 함께 나타난다
    body = (
      <>
        {data ? (
          <div className={styles.detailTabs}>
            <LinkTabs
              label="공연 메뉴"
              items={[
                { label: '영상', href: `${base}/videos` },
                { label: '곡', href: `${base}/songs` },
                { label: '명단', href: `${base}/members` },
              ]}
            />
          </div>
        ) : (
          showSkeleton && (
            <Skeleton>
              <SkeletonBlock height={44} />
            </Skeleton>
          )
        )}
        <Outlet />
      </>
    );
  }

  return (
    <>
      <ScreenHeader
        title={missing ? undefined : data?.name}
        fallback={listHref}
        action={
          isLeader && data && !missing ? (
            <MoreMenu items={[{ label: '공연 수정', onSelect: () => setEditing(true) }]} />
          ) : undefined
        }
      />
      {body}
      {data && !missing && <EditPerformanceSheet open={editing} onOpenChange={setEditing} performance={data} />}
    </>
  );
}
