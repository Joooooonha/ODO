import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation } from '@tanstack/react-router';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import {
  addNotification,
  fetchUnseen,
  markOpened,
  notificationsKey,
  notificationsQuery,
  topSeqOf,
  type NotificationData,
} from './notificationApi';
import { setHasNew } from './notificationStore';
import { runNotificationStream } from './notificationStream';

const INBOX_PATH = '/notifications';

function subscribeVisibility(callback: () => void) {
  document.addEventListener('visibilitychange', callback);
  return () => document.removeEventListener('visibilitychange', callback);
}
const isVisible = () => document.visibilityState === 'visible';

/**
 * 로그인한 동안 앱에 하나만 있는 알림 연결. 화면이 없다. 11_Notification_spec.md "열기와 새 알림 표시", "실시간 연결"
 * - 앱을 열면 새 알림 표시와 목록 첫 페이지를 받고, 그 맨 위 순번으로 실시간 연결을 시작한다. 알림함은 이 목록을 그대로 쓴다.
 * - 새 알림이 오면 목록 맨 앞에 붙이고, 알림함을 보고 있지 않으면 알림 점을 켠다.
 * - 알림함을 보는 동안에는 화면에 보인 맨 위 순번을 "열었다"로 보낸다. 화면이 보일 때(앱이 앞에 있을 때)만 보낸다.
 */
export function NotificationLive() {
  const queryClient = useQueryClient();
  const list = useInfiniteQuery(notificationsQuery);
  const onInbox = useLocation({ select: (location) => location.pathname === INBOX_PATH });
  const visible = useSyncExternalStore(subscribeVisibility, isVisible, () => true);
  const ready = list.isSuccess;
  const topSeq = topSeqOf(list.data);

  // 알림함을 보고 있는 중인지는 연결 콜백이 늘 최신 값으로 읽는다
  const onInboxRef = useRef(onInbox);
  useEffect(() => {
    onInboxRef.current = onInbox;
  });

  // 앱을 열 때 새 알림 표시를 읽는다. 실패해도 알리지 않는다(다음에 열 때 다시 읽는다)
  useEffect(() => {
    let cancelled = false;
    fetchUnseen()
      .then(({ hasNew }) => {
        if (!cancelled && !onInboxRef.current) setHasNew(hasNew);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // 목록 첫 페이지를 받으면 실시간 연결을 시작한다
  const started = useRef(false);
  useEffect(() => {
    if (!ready || started.current) return;
    started.current = true;
    const controller = new AbortController();
    const startSeq = topSeqOf(queryClient.getQueryData<NotificationData>(notificationsKey));
    void runNotificationStream({
      signal: controller.signal,
      startSeq,
      onNotification: (item) => {
        addNotification(queryClient, item);
        if (!onInboxRef.current) setHasNew(true);
      },
      onReset: async () => {
        await queryClient.resetQueries({ queryKey: notificationsKey });
        return topSeqOf(queryClient.getQueryData<NotificationData>(notificationsKey));
      },
    });
    return () => {
      started.current = false;
      controller.abort();
    };
  }, [ready, queryClient]);

  // 알림함을 보고 있고 화면이 보이면, 맨 위 순번이 지난번보다 클 때 "열었다"를 보낸다
  const sent = useRef<number | null>(null);
  useEffect(() => {
    if (!ready || !onInbox || !visible) return;
    setHasNew(false);
    if (sent.current !== null && topSeq <= sent.current) return;
    const previous = sent.current;
    sent.current = topSeq;
    markOpened(topSeq).catch(() => {
      // 못 보냈으면 다음에 다시 보낸다
      if (sent.current === topSeq) sent.current = previous;
    });
  }, [ready, onInbox, visible, topSeq]);

  return null;
}
