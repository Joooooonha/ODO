import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { ApiError } from '../api/http';
import { errorMessage } from '../api/errorMessage';
import { formatDateGroup, formatElapsed } from '../time/format';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { EmptyState } from '../ui/EmptyState';
import { GroupHeader } from '../ui/GroupHeader';
import { IconButton } from '../ui/IconButton';
import { LoadFailed } from '../ui/LoadFailed';
import { Skeleton, SkeletonBlock } from '../ui/Skeleton';
import { Spinner } from '../ui/Spinner';
import { showToast } from '../ui/toast';
import { useDelayedVisible } from '../ui/useDelayedVisible';
import { X } from 'lucide-react';
import {
  clearNotifications,
  deleteNotification,
  notificationsQuery,
  removeNotification,
  removeNotificationsUpTo,
  restoreNotification,
  topSeqOf,
  type NotificationItem,
} from './notificationApi';
import { describeNotification, KIND_ICONS } from './notificationText';
import styles from './notification.module.css';

/** 알림함. 11_Notification_spec.md 화면 섹션의 "알림함", "알림 문구", "하나 지우기와 비우기", "더 불러오기", "상태별 화면" */
export function NotificationScreen() {
  const queryClient = useQueryClient();
  const query = useInfiniteQuery(notificationsQuery);
  const showSkeleton = useDelayedVisible(query.isPending);
  const [confirming, setConfirming] = useState(false);
  const [clearing, setClearing] = useState(false);

  const items = query.data?.pages.flatMap((page) => page.items) ?? [];
  const groups = groupByDate(items);

  async function remove(item: NotificationItem) {
    // 확인 없이 바로 빼고, 실패하면 되돌린다. 이미 지워진 알림(404)은 성공으로 본다
    removeNotification(queryClient, item.id);
    try {
      await deleteNotification(item.id);
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return;
      restoreNotification(queryClient, item);
      showToast('알림을 지우지 못했어요');
    }
  }

  async function clearAll() {
    // 화면에 보인 맨 위 순번까지 지운다. 그 뒤에 온 알림은 남는다
    const upTo = topSeqOf(query.data);
    setClearing(true);
    try {
      await clearNotifications(upTo);
      removeNotificationsUpTo(queryClient, upTo);
      showToast('알림함을 비웠어요');
    } catch (error) {
      showToast(errorMessage(error));
    } finally {
      setClearing(false);
      setConfirming(false);
    }
  }

  return (
    <section data-testid="screen-notifications" className={styles.screen}>
      <div className={styles.head}>
        <h1 className={styles.title}>알림</h1>
        {items.length > 0 && (
          <Button variant="danger" onClick={() => setConfirming(true)}>
            비우기
          </Button>
        )}
      </div>

      {query.isError && !query.data ? (
        <LoadFailed error={query.error} onRetry={() => query.refetch()} />
      ) : query.isPending ? (
        showSkeleton && <NotificationSkeleton />
      ) : items.length === 0 ? (
        <EmptyState title="알림이 없어요" description="일정이나 공연에 바뀐 것이 생기면 여기에 알려 드려요" />
      ) : (
        <>
          {groups.map((group) => (
            <div key={group.label} className={styles.groupWrap}>
              <GroupHeader>{group.label}</GroupHeader>
              <div data-testid="notification-group" className={styles.group}>
                {group.items.map((item) => (
                  <NotificationRow key={item.id} item={item} onRemove={() => void remove(item)} />
                ))}
              </div>
            </div>
          ))}
          <MoreArea
            hasNextPage={query.hasNextPage}
            isFetchNextPageError={query.isFetchNextPageError}
            isFetchingNextPage={query.isFetchingNextPage}
            fetchNextPage={query.fetchNextPage}
          />
        </>
      )}

      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="알림함을 비울까요?"
        description="모든 팀의 알림이 지워지고 되돌릴 수 없어요"
        confirmLabel="비우기"
        pending={clearing}
        onConfirm={() => void clearAll()}
      />
    </section>
  );
}

/** 같은 날(한국 시간)의 알림을 이어서 묶는다. 목록이 최신순이라 날짜도 이어진다 */
function groupByDate(items: NotificationItem[]) {
  const groups: { label: string; items: NotificationItem[] }[] = [];
  for (const item of items) {
    const label = formatDateGroup(item.createdAt);
    const last = groups.at(-1);
    if (last?.label === label) last.items.push(item);
    else groups.push({ label, items: [item] });
  }
  return groups;
}

function NotificationRow({ item, onRemove }: { item: NotificationItem; onRemove: () => void }) {
  const { kind, text } = describeNotification(item);
  const Icon = KIND_ICONS[kind];
  const meta = [item.team.name, item.actor?.name, formatElapsed(item.createdAt)].filter(Boolean).join(' · ');
  return (
    <div data-testid="notification" data-seq={item.seq} data-kind={kind} className={styles.row}>
      <span data-testid="kind-icon" aria-hidden="true" className={styles.kind}>
        <Icon size={20} strokeWidth={2} />
      </span>
      <div className={styles.text}>
        <p data-testid="notification-meta" className={styles.meta}>
          {meta}
        </p>
        <p data-testid="notification-text" className={styles.body}>
          {text}
        </p>
      </div>
      <IconButton label="알림 지우기" icon={X} onClick={onRemove} className={styles.remove} />
    </div>
  );
}

interface MoreAreaProps {
  hasNextPage: boolean;
  isFetchNextPageError: boolean;
  isFetchingNextPage: boolean;
  fetchNextPage: () => Promise<unknown>;
}

/** 목록 끝: 닿으면 다음 20개를 이어 붙인다. 불러오는 동안 스피너, 못 불러오면 안내와 "다시 불러오기" */
function MoreArea({ hasNextPage, isFetchNextPageError, isFetchingNextPage, fetchNextPage }: MoreAreaProps) {
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = end.current;
    if (!node || typeof IntersectionObserver === 'undefined' || !hasNextPage || isFetchNextPageError) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting) && !isFetchingNextPage) void fetchNextPage();
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchNextPageError, isFetchingNextPage, fetchNextPage]);

  if (!hasNextPage) return null;
  return (
    <div ref={end} className={styles.more}>
      {isFetchNextPageError ? (
        <>
          <p className={styles.moreFailed}>더 불러오지 못했어요</p>
          <Button variant="secondary" size="small" onClick={() => void fetchNextPage()}>
            다시 불러오기
          </Button>
        </>
      ) : (
        isFetchingNextPage && <Spinner size={20} />
      )}
    </div>
  );
}

function NotificationSkeleton() {
  return (
    <Skeleton>
      <SkeletonBlock width={60} height={16} />
      <div className={styles.group}>
        {[0, 1, 2, 3].map((index) => (
          <div key={index} className={styles.row}>
            <SkeletonBlock width={40} height={40} />
            <SkeletonBlock width="70%" height={40} />
          </div>
        ))}
      </div>
    </Skeleton>
  );
}
