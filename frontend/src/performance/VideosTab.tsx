import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useParams } from '@tanstack/react-router';
import { CalendarDays, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useSession } from '../auth/session';
import { formatDateGroup, formatMonthDay } from '../time/format';
import { fromSeoulInstant, toSeoulInstant } from '../time/seoul';
import { memberLabel } from '../team/teamApi';
import { BottomAction } from '../ui/BottomAction';
import { Button } from '../ui/Button';
import { ButtonLink } from '../ui/ButtonLink';
import { EmptyState } from '../ui/EmptyState';
import { IconButton } from '../ui/IconButton';
import { ListRow } from '../ui/ListRow';
import { LoadFailed } from '../ui/LoadFailed';
import { Section } from '../ui/Section';
import { Skeleton, SkeletonBlock } from '../ui/Skeleton';
import { useDelayedVisible } from '../ui/useDelayedVisible';
import { performanceQuery, rosterQuery } from './performanceApi';
import { videosQuery, type DateRange, type PracticeVideoItem } from './practiceVideoApi';
import { RangeSheet } from './RangeSheet';
import { ServerUploadRow, UploadEntryRow } from './UploadRows';
import { useUploads } from './uploadStore';
import styles from './video.module.css';

/** 영상 탭. 08_PracticeVideo_spec.md 화면 섹션의 "영상 목록", "상태별 화면" */
export function VideosTab() {
  const signedIn = useSession((state) => state.status === 'authenticated');
  return (
    <section data-testid="screen-performance-videos" className={styles.body}>
      {signedIn && <VideosContent />}
    </section>
  );
}

const rangeText = (range: DateRange) => {
  const day = (date: string | null) => (date ? formatMonthDay(toSeoulInstant(date, '00:00')) : '');
  return `${day(range.from)} ~ ${day(range.to)}`;
};

function VideosContent() {
  const { teamId: teamIdText, performanceId: performanceIdText } = useParams({ strict: false });
  const teamId = Number(teamIdText);
  const performanceId = Number(performanceIdText);
  const [range, setRange] = useState<DateRange | null>(null);
  const [rangeOpen, setRangeOpen] = useState(false);
  const videos = useInfiniteQuery(videosQuery(performanceId, range));
  const performance = useQuery(performanceQuery(performanceId));
  // 목록 API에는 올린 사람의 이름만 있어, 기수는 공연 명단에서 찾는다(못 찾으면 이름만 쓴다)
  const roster = useQuery(rosterQuery(performanceId));
  const showSkeleton = useDelayedVisible(videos.isPending);
  const isDirector = performance.data?.myRole === 'DIRECTOR';
  const localUploads = useUploads((state) => state.uploads).filter((entry) => entry.performanceId === performanceId);

  // 목록 끝에 닿으면 다음 20개를 이어 붙인다
  const sentinel = useRef<HTMLDivElement>(null);
  const { hasNextPage, isFetchNextPageError, isFetchingNextPage, fetchNextPage } = videos;
  useEffect(() => {
    const node = sentinel.current;
    if (!node || typeof IntersectionObserver === 'undefined' || !hasNextPage || isFetchNextPageError) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting) && !isFetchingNextPage) void fetchNextPage();
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchNextPageError, isFetchingNextPage, fetchNextPage]);

  if (!videos.data) {
    if (videos.isError) return <LoadFailed error={videos.error} onRetry={() => videos.refetch()} />;
    return (
      showSkeleton && (
        <Skeleton>
          {[0, 1].map((index) => (
            <Section key={index} label="불러오는 중">
              <SkeletonBlock height={44} />
              <SkeletonBlock height={44} />
            </Section>
          ))}
        </Skeleton>
      )
    );
  }

  const items = videos.data.pages.flatMap((page) => page.items);
  const localIds = new Set(localUploads.map((entry) => entry.videoId));
  // 이 기기가 올리는 영상은 서버 목록에도 업로드 중으로 오니 한 번만 보인다
  const serverUploading = items.filter((item) => item.status === 'UPLOADING' && !localIds.has(item.id));
  const ready = items.filter((item) => item.status === 'READY');
  const hasUploading = localUploads.length > 0 || serverUploading.length > 0;

  const groups: { key: string; label: string; items: PracticeVideoItem[] }[] = [];
  for (const item of ready) {
    const key = fromSeoulInstant(item.uploadedAt).date;
    const last = groups.at(-1);
    if (last?.key === key) last.items.push(item);
    else groups.push({ key, label: formatDateGroup(item.uploadedAt), items: [item] });
  }

  const generationOf = (accountId: number) =>
    roster.data?.find((member) => member.accountId === accountId)?.generation ?? null;

  return (
    <>
      {isDirector && (
        <BottomAction screen="gray">
          <ButtonLink variant="primary" href={`/teams/${teamId}/performances/${performanceId}/videos/new`}>
            영상 올리기
          </ButtonLink>
        </BottomAction>
      )}
      <div className={styles.tools}>
        {range ? (
          <>
            <span className={styles.rangeChip}>{rangeText(range)}</span>
            <IconButton label="기간 지우기" icon={X} onClick={() => setRange(null)} />
          </>
        ) : (
          <Button variant="secondary" size="small" onClick={() => setRangeOpen(true)}>
            <CalendarDays size={16} aria-hidden="true" /> 기간으로 찾기
          </Button>
        )}
      </div>
      {hasUploading && (
        <Section title="올리는 중">
          {localUploads.map((entry) => (
            <UploadEntryRow key={entry.id} entry={entry} />
          ))}
          {serverUploading.map((video) => (
            <ServerUploadRow key={video.id} video={video} performanceId={performanceId} />
          ))}
        </Section>
      )}
      {groups.map((group) => (
        <Section key={group.key} title={group.label}>
          {group.items.map((video) => (
            <ListRow
              key={video.id}
              href={`/teams/${teamId}/videos/${video.id}`}
              title={
                <span className={styles.rowTitle}>
                  {video.viewedByMe === false && (
                    <span data-testid="unseen-dot" aria-hidden="true" className={styles.dot} />
                  )}
                  <span>{video.title}</span>
                  {video.viewedByMe === false && <span className="sr-only">보지 않은 영상</span>}
                </span>
              }
              description={`${video.songName} · ${memberLabel({ name: video.uploaderName, generation: generationOf(video.uploaderAccountId) })}`}
              trailing={<span className={styles.plays}>재생 {video.playCount}</span>}
            />
          ))}
        </Section>
      ))}
      {ready.length === 0 && !hasUploading && (
        <EmptyState
          title={
            range
              ? '이 기간에 올린 영상이 없어요'
              : isDirector
                ? '첫 연습 영상을 올려 보세요'
                : '디렉터가 영상을 올리면 여기에 보여요'
          }
          action={range ? { label: '기간 지우기', onClick: () => setRange(null) } : undefined}
        />
      )}
      {videos.hasNextPage && (
        <div className={styles.more}>
          {videos.isFetchNextPageError ? (
            <LoadFailed compact error={videos.error} onRetry={() => videos.fetchNextPage()} />
          ) : (
            <Button variant="secondary" pending={videos.isFetchingNextPage} onClick={() => void videos.fetchNextPage()}>
              더 보기
            </Button>
          )}
        </div>
      )}
      <div ref={sentinel} className={styles.sentinel} />
      <RangeSheet open={rangeOpen} onOpenChange={setRangeOpen} range={range} onApply={setRange} />
    </>
  );
}
