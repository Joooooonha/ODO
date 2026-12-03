import type { UseQueryResult } from '@tanstack/react-query';
import { useEffect, useRef, type ReactNode } from 'react';
import { formatElapsed, formatVideoTime } from '../time/format';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { EmptyState } from '../ui/EmptyState';
import { LoadFailed } from '../ui/LoadFailed';
import { Skeleton, SkeletonBlock } from '../ui/Skeleton';
import { useDelayedVisible } from '../ui/useDelayedVisible';
import { memberLabel } from '../team/teamApi';
import { useClockSecond, type PlayerClock } from './playerClock';
import type { VideoComment, VideoThread } from './practiceVideoApi';
import styles from './videoComments.module.css';

/** 재생 위치가 스레드 시점부터 이 초 안이면 그 스레드를 강조한다. DESIGN.md 6번 "코멘트 스레드" */
const HIGHLIGHT_SECONDS = 5;

export interface ScrollRequest {
  threadId: number;
  /** 같은 스레드를 다시 요청해도 알아채도록 늘어나는 번호 */
  count: number;
}

interface VideoCommentsProps {
  threads: UseQueryResult<VideoThread[]>;
  /** 공연 명단을 아직 받는 중이면 이름 앞의 기수가 없다가 생겨 깜빡이므로, 받은 뒤에 보여 준다 */
  rosterPending: boolean;
  generationOf: (accountId: number) => number | null;
  clock: PlayerClock;
  expandedId: number | null;
  onToggle: (thread: VideoThread) => void;
  onReply: (thread: VideoThread) => void;
  scrollRequest: ScrollRequest | null;
  /** PC에서 열 맨 아래에 두는 입력 영역 */
  composer?: ReactNode;
}

/** 코멘트 목록: "코멘트 N" 머리글과 시점 순 스레드. 08_PracticeVideo_spec.md "영상 상세", "스레드 동작" */
export function VideoComments({
  threads,
  rosterPending,
  generationOf,
  clock,
  expandedId,
  onToggle,
  onReply,
  scrollRequest,
  composer,
}: VideoCommentsProps) {
  const nodes = useRef(new Map<number, HTMLElement>());
  const second = useClockSecond(clock);
  const loading = threads.isPending || (threads.isSuccess && rosterPending);
  const showSkeleton = useDelayedVisible(loading);

  // 점을 눌렀을 때만 그 스레드가 보이게 스크롤한다. 재생 위치를 따라 저절로 스크롤하지 않는다
  useEffect(() => {
    if (!scrollRequest) return;
    nodes.current.get(scrollRequest.threadId)?.scrollIntoView?.({ block: 'nearest' });
  }, [scrollRequest]);

  const labelOf = (comment: VideoComment) =>
    memberLabel({ name: comment.authorName, generation: generationOf(comment.authorAccountId) });

  let body: ReactNode;
  if (threads.isError) {
    body = (
      <div className={styles.status}>
        <LoadFailed
          error={threads.error}
          level={3}
          title="코멘트를 불러오지 못했어요"
          onRetry={() => threads.refetch()}
        />
      </div>
    );
  } else if (loading) {
    body = showSkeleton && (
      <div className={styles.status}>
        <Skeleton>
          <SkeletonBlock height={56} />
          <SkeletonBlock height={56} />
          <SkeletonBlock height={56} />
        </Skeleton>
      </div>
    );
  } else {
    const list = threads.data ?? [];
    const total = list.reduce((sum, thread) => sum + thread.comments.length, 0);
    body = (
      <>
        <h2 className={styles.heading}>{`코멘트 ${total}`}</h2>
        {list.length === 0 && (
          <div className={styles.status}>
            <EmptyState
              title="아직 코멘트가 없어요"
              description="헷갈리는 동작이 있으면 그 시점에 코멘트를 남겨 보세요"
            />
          </div>
        )}
        <ul data-testid="thread-list" className={styles.list}>
          {list.map((thread) => {
            const first = thread.comments[0];
            if (!first) return null;
            const expanded = thread.id === expandedId;
            const highlighted = second >= thread.positionSeconds && second < thread.positionSeconds + HIGHLIGHT_SECONDS;
            return (
              <li
                key={thread.id}
                ref={(node) => {
                  if (node) nodes.current.set(thread.id, node);
                  else nodes.current.delete(thread.id);
                }}
                data-testid="thread"
                data-position={thread.positionSeconds}
                data-expanded={expanded ? 'true' : 'false'}
                data-highlight={highlighted ? 'true' : 'false'}
                className={styles.thread}
              >
                <button
                  type="button"
                  data-testid="thread-toggle"
                  aria-expanded={expanded}
                  className={styles.toggle}
                  onClick={() => onToggle(thread)}
                >
                  {expanded ? (
                    <span data-testid="thread-header" className={styles.header}>
                      <span data-testid="thread-time" className={styles.time}>
                        {formatVideoTime(thread.positionSeconds)}
                      </span>
                      <span className={styles.count}>{`코멘트 ${thread.comments.length}개`}</span>
                    </span>
                  ) : (
                    <>
                      <span data-testid="thread-time" className={styles.time}>
                        {formatVideoTime(thread.positionSeconds)}
                      </span>
                      <span className={styles.summary}>
                        <span className={styles.byline}>
                          <span className={styles.author}>{labelOf(first)}</span>
                          <span className={styles.when}>{`· ${formatElapsed(first.createdAt)}`}</span>
                        </span>
                        <span data-testid="thread-preview" className={styles.preview}>
                          {first.content}
                        </span>
                        {thread.comments.length > 1 && (
                          <span className={styles.replies}>{`답 ${thread.comments.length - 1}개`}</span>
                        )}
                      </span>
                    </>
                  )}
                </button>
                {expanded && (
                  <div className={styles.expandedBody}>
                    <ul className={styles.comments}>
                      {thread.comments.map((comment, index) => (
                        <li
                          key={comment.id}
                          data-testid="comment"
                          data-reply={index > 0 ? 'true' : 'false'}
                          className={styles.comment}
                        >
                          <Avatar name={comment.authorName} size="comment" />
                          <div className={styles.commentBody}>
                            <p className={styles.byline}>
                              <span className={styles.author}>{labelOf(comment)}</span>
                              <span className={styles.when}>{`· ${formatElapsed(comment.createdAt)}`}</span>
                            </p>
                            <p className={styles.text}>{comment.content}</p>
                          </div>
                        </li>
                      ))}
                    </ul>
                    <div className={styles.replyAction}>
                      <Button variant="text" size="small" onClick={() => onReply(thread)}>
                        답하기
                      </Button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </>
    );
  }

  return (
    <section data-testid="video-comments" aria-label="코멘트" className={styles.section}>
      {body}
      {composer}
    </section>
  );
}
