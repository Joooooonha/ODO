import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams, useRouter } from '@tanstack/react-router';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ApiError } from '../api/http';
import { errorMessage } from '../api/errorMessage';
import { useSession } from '../auth/session';
import { memberLabel } from '../team/teamApi';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { LoadFailed } from '../ui/LoadFailed';
import { Missing } from '../ui/Missing';
import { MoreMenu } from '../ui/MoreMenu';
import { ScreenHeader } from '../ui/ScreenHeader';
import { Section } from '../ui/Section';
import { Skeleton, SkeletonBlock } from '../ui/Skeleton';
import { showToast } from '../ui/toast';
import { useDelayedVisible } from '../ui/useDelayedVisible';
import { rosterQuery } from './performanceApi';
import {
  deleteVideo,
  recordVideoPlay,
  recordVideoView,
  videoKey,
  videoQuery,
  videosKey,
  type PracticeVideoDetail,
} from './practiceVideoApi';
import { VideoPlayer } from './VideoPlayer';
import styles from './videoDetail.module.css';

/** 영상 상세. 08_PracticeVideo_spec.md 화면 섹션의 "영상 상세", "기록과 재생 주소", "올린 디렉터의 더 보기", "상태별 화면" */
export function VideoDetailScreen() {
  const signedIn = useSession((state) => state.status === 'authenticated');
  const { teamId, videoId } = useParams({ strict: false });
  return (
    <section data-testid="screen-video-detail">
      {signedIn && <DetailContent teamId={Number(teamId)} videoId={Number(videoId)} />}
    </section>
  );
}

/** 없거나(404) 아직 올리는 중(409)인 영상, 그 밖의 오류를 화면 자리에 보여 준다. 수정과 시청 현황 화면도 쓴다 */
export function VideoUnavailable({
  teamId,
  error,
  onRetry,
}: {
  teamId: number;
  error: unknown;
  onRetry: () => unknown;
}) {
  const back = { label: '영상 목록으로', href: `/teams/${teamId}/performances` };
  const code = error instanceof ApiError ? error.code : null;
  const status = error instanceof ApiError ? error.status : null;
  return (
    <>
      <ScreenHeader fallback={back.href} />
      {code === 'PRACTICE_VIDEO_NOT_READY' || status === 409 ? (
        <Missing title="아직 올리는 중인 영상이에요" description="업로드가 끝나면 볼 수 있어요" back={back} />
      ) : status === 404 ? (
        <Missing title="찾을 수 없는 영상이에요" back={back} />
      ) : (
        <LoadFailed error={error} onRetry={onRetry} />
      )}
    </>
  );
}

function DetailContent({ teamId, videoId }: { teamId: number; videoId: number }) {
  const query = useQuery(videoQuery(videoId));
  const showSkeleton = useDelayedVisible(query.isPending);
  if (query.data) return <Loaded teamId={teamId} video={query.data} refetch={() => query.refetch()} />;
  if (query.isError) return <VideoUnavailable teamId={teamId} error={query.error} onRetry={() => query.refetch()} />;
  return (
    <>
      <ScreenHeader fallback={`/teams/${teamId}/performances`} />
      {showSkeleton && (
        <Skeleton>
          <SkeletonBlock height={211} />
          <Section label="불러오는 중">
            <SkeletonBlock width="70%" height={24} />
            <SkeletonBlock width="50%" />
          </Section>
          <Section label="불러오는 중">
            <SkeletonBlock height={44} />
            <SkeletonBlock height={44} />
          </Section>
        </Skeleton>
      )}
    </>
  );
}

function Loaded({
  teamId,
  video,
  refetch,
}: {
  teamId: number;
  video: PracticeVideoDetail;
  refetch: () => Promise<{ data?: PracticeVideoDetail }>;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const roster = useQuery(rosterQuery(video.performanceId));
  const [extraPlays, setExtraPlays] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const listHref = `/teams/${teamId}/performances/${video.performanceId}/videos`;

  // 화면에 들어오면 시청 확인을 한 번 기록한다. 실패해도 알리지 않는다(다음에 들어올 때 다시 기록된다)
  const recorded = useRef<number | null>(null);
  useEffect(() => {
    if (recorded.current === video.id) return;
    recorded.current = video.id;
    recordVideoView(video.id)
      .then(() => {
        if (video.viewedByMe === false)
          void queryClient.invalidateQueries({ queryKey: videosKey(video.performanceId) });
      })
      .catch(() => {});
  }, [queryClient, video.id, video.performanceId, video.viewedByMe]);

  function firstPlay() {
    setExtraPlays(1);
    recordVideoPlay(video.id).catch(() => {});
  }

  async function remove() {
    setDeleting(true);
    try {
      await deleteVideo(video.id);
    } catch (error) {
      // 이미 지워졌으면(404) 지운 것으로 본다
      if (!(error instanceof ApiError && error.status === 404)) {
        setDeleting(false);
        setConfirming(false);
        showToast(errorMessage(error));
        return;
      }
    }
    void queryClient.invalidateQueries({ queryKey: videosKey(video.performanceId) });
    await router.navigate({ href: listHref, replace: true });
    queryClient.removeQueries({ queryKey: videoKey(video.id) });
    showToast('영상을 삭제했어요');
  }

  const generation = roster.data?.find((member) => member.accountId === video.uploaderAccountId)?.generation ?? null;

  return (
    <div className={styles.page}>
      <div className={styles.main}>
        <VideoPlayer
          playback={video.playback}
          fallback={listHref}
          onFirstPlay={firstPlay}
          onRefresh={async () => (await refetch()).data?.playback ?? null}
          more={
            video.mine && (
              <MoreMenu
                tone="video"
                items={[
                  {
                    label: '정보 수정',
                    onSelect: () => void router.navigate({ href: `/teams/${teamId}/videos/${video.id}/edit` }),
                  },
                  {
                    label: '시청 현황',
                    onSelect: () => void router.navigate({ href: `/teams/${teamId}/videos/${video.id}/views` }),
                  },
                  { label: '삭제', danger: true, onSelect: () => setConfirming(true) },
                ]}
              />
            )
          }
        />
        <div className={styles.info}>
          <h1 className={styles.title}>{video.title}</h1>
          <p className={styles.meta}>
            {`${video.songName} · ${memberLabel({ name: video.uploaderName, generation })} · 재생 ${video.playCount + extraPlays}회`}
          </p>
          {video.description && <Description text={video.description} />}
        </div>
      </div>
      <section data-testid="video-comments" aria-label="코멘트" className={styles.comments}>
        <p className={styles.soon}>코멘트는 곧 만나요</p>
      </section>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="이 영상을 삭제할까요?"
        description="달린 코멘트도 함께 지워지고 되돌릴 수 없어요"
        confirmLabel="삭제"
        pending={deleting}
        onConfirm={remove}
      />
    </div>
  );
}

/** 설명: 두 줄까지 보이고, 넘치면 "더 보기"로 펼친다 */
function Description({ text }: { text: string }) {
  const node = useRef<HTMLParagraphElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflowing, setOverflowing] = useState(false);
  useLayoutEffect(() => {
    const element = node.current;
    if (element) setOverflowing(element.scrollHeight > element.clientHeight + 1);
  }, [text]);
  return (
    <div data-testid="video-description" className={styles.description}>
      <p ref={node} className={styles.descriptionText} data-expanded={expanded || undefined}>
        {text}
      </p>
      {overflowing && !expanded && (
        <button type="button" className={styles.expand} aria-label="설명 더 보기" onClick={() => setExpanded(true)}>
          더 보기
        </button>
      )}
    </div>
  );
}
