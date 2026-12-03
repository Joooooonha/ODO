import { useQuery } from '@tanstack/react-query';
import { useParams } from '@tanstack/react-router';
import { useSession } from '../auth/session';
import { formatElapsed } from '../time/format';
import { memberLabel } from '../team/teamApi';
import { Avatar } from '../ui/Avatar';
import { ListRow } from '../ui/ListRow';
import { ProgressBar } from '../ui/ProgressBar';
import { ScreenHeader } from '../ui/ScreenHeader';
import { Section } from '../ui/Section';
import { Skeleton, SkeletonBlock } from '../ui/Skeleton';
import { Missing } from '../ui/Missing';
import { LoadFailed } from '../ui/LoadFailed';
import { ApiError } from '../api/http';
import { useDelayedVisible } from '../ui/useDelayedVisible';
import { videoQuery, videoViewsQuery } from './practiceVideoApi';
import styles from './videoViews.module.css';

/** 시청 현황(올린 디렉터). 08_PracticeVideo_spec.md 화면 섹션의 "시청 현황", "상태별 화면" */
export function VideoViewsScreen() {
  const signedIn = useSession((state) => state.status === 'authenticated');
  const { teamId, videoId } = useParams({ strict: false });
  return (
    <section data-testid="screen-video-views">
      <ScreenHeader title="시청 현황" fallback={`/teams/${teamId}/videos/${videoId}`} />
      {signedIn && <ViewsContent teamId={Number(teamId)} videoId={Number(videoId)} />}
    </section>
  );
}

function ViewsContent({ teamId, videoId }: { teamId: number; videoId: number }) {
  const views = useQuery(videoViewsQuery(videoId));
  // 제목은 상세에서 가져온다. 못 가져와도 현황은 보여 준다
  const video = useQuery(videoQuery(videoId));
  const showSkeleton = useDelayedVisible(views.isPending);

  if (views.isError) {
    const back = { label: '영상 목록으로', href: `/teams/${teamId}/performances` };
    const status = views.error instanceof ApiError ? views.error.status : null;
    if (status === 403) return <Missing title="올린 사람만 볼 수 있어요" back={back} />;
    if (status === 404) return <Missing title="찾을 수 없는 영상이에요" back={back} />;
    if (status === 409)
      return <Missing title="아직 올리는 중인 영상이에요" description="업로드가 끝나면 볼 수 있어요" back={back} />;
    return <LoadFailed error={views.error} onRetry={() => views.refetch()} />;
  }
  if (!views.data) {
    return (
      showSkeleton && (
        <Skeleton>
          <Section label="불러오는 중">
            <SkeletonBlock width="60%" />
            <SkeletonBlock width="40%" height={24} />
            <SkeletonBlock height={4} />
          </Section>
          <Section label="불러오는 중">
            <SkeletonBlock height={44} />
            <SkeletonBlock height={44} />
          </Section>
        </Skeleton>
      )
    );
  }

  const { targetCount, viewedCount, viewed, notViewed } = views.data;
  const percent = targetCount > 0 ? Math.round((viewedCount / targetCount) * 100) : 0;
  return (
    <div className={styles.body}>
      <Section label="시청 요약">
        {video.data && <p className={styles.videoTitle}>{video.data.title}</p>}
        <p className={styles.summary}>{`${targetCount}명 중 ${viewedCount}명이 봤어요`}</p>
        <ProgressBar value={percent} label="시청률" />
      </Section>
      {notViewed.length > 0 && (
        <Section title="안 본 사람" count={notViewed.length}>
          <ul className={styles.list}>
            {notViewed.map((person) => (
              <li key={person.accountId}>
                <ListRow leading={<Avatar name={person.name} />} title={memberLabel(person)} />
              </li>
            ))}
          </ul>
        </Section>
      )}
      {viewed.length > 0 && (
        <Section title="본 사람" count={viewed.length}>
          <ul className={styles.list}>
            {viewed.map((person) => (
              <li key={person.accountId}>
                <ListRow
                  leading={<Avatar name={person.name} />}
                  title={memberLabel(person)}
                  trailing={<span className={styles.viewedAt}>{formatElapsed(person.viewedAt)}</span>}
                />
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}
