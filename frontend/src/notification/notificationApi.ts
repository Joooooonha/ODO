import { infiniteQueryOptions, type InfiniteData, type QueryClient } from '@tanstack/react-query';
import { api } from '../api/http';

// 알림 API와 알림 목록 캐시. 11_Notification_spec.md API 명세

export interface NotificationItem {
  id: number;
  /** 내 알림함 안의 번호. 커서, 비우기, 열기, 실시간 연결의 Last-Event-ID가 모두 이 값이다 */
  seq: number;
  type: string;
  team: { id: number; name: string };
  actor: { accountId: number; name: string } | null;
  target: { type: string; id: number; name: string | null; deleted: boolean };
  detail: { status?: string } | null;
  createdAt: string;
}

export interface NotificationPage {
  items: NotificationItem[];
  nextCursor: number | null;
}

export type NotificationData = InfiniteData<NotificationPage, number | null>;

export const notificationsKey = ['notifications'] as const;

/**
 * 알림 목록(20개씩, 순번 커서). 앱이 열려 있는 동안 실시간 연결이 이 캐시에 알림을 붙이므로,
 * 다시 읽는 것은 처음 열 때와 reset을 받을 때뿐이다.
 */
export const notificationsQuery = infiniteQueryOptions({
  queryKey: notificationsKey,
  initialPageParam: null as number | null,
  queryFn: ({ pageParam }) =>
    api<NotificationPage>(pageParam === null ? '/api/notifications' : `/api/notifications?cursor=${pageParam}`),
  getNextPageParam: (page) => page.nextCursor,
  staleTime: Infinity,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
});

export const fetchUnseen = () => api<{ hasNew: boolean }>('/api/notifications/unseen');
export const markOpened = (seq: number) => api<void>('/api/notifications/opened', { method: 'PUT', body: { seq } });
export const deleteNotification = (id: number) => api<void>(`/api/notifications/${id}`, { method: 'DELETE' });
export const clearNotifications = (upTo: number) => api<void>(`/api/notifications?upTo=${upTo}`, { method: 'DELETE' });

/** 화면에 보이는 맨 위 알림의 순번. 알림이 없으면 0 */
export function topSeqOf(data: { pages: NotificationPage[] } | undefined): number {
  return data?.pages[0]?.items[0]?.seq ?? 0;
}

/** 새 알림을 목록 맨 앞에 붙인다. 목록을 아직 받지 않았으면 붙일 곳이 없어 건너뛴다 */
export function addNotification(queryClient: QueryClient, item: NotificationItem) {
  queryClient.setQueryData<NotificationData>(notificationsKey, (data) => {
    if (!data || data.pages.length === 0) return data;
    const [first, ...rest] = data.pages;
    return { ...data, pages: [{ ...first!, items: [item, ...first!.items] }, ...rest] };
  });
}

function mapItems(data: NotificationData, change: (items: NotificationItem[]) => NotificationItem[]): NotificationData {
  return { ...data, pages: data.pages.map((page) => ({ ...page, items: change(page.items) })) };
}

/** 알림 하나를 목록에서 뺀다 */
export function removeNotification(queryClient: QueryClient, id: number) {
  queryClient.setQueryData<NotificationData>(notificationsKey, (data) =>
    data ? mapItems(data, (items) => items.filter((item) => item.id !== id)) : data,
  );
}

/** 순번 이하의 알림을 모두 뺀다(비우기) */
export function removeNotificationsUpTo(queryClient: QueryClient, upTo: number) {
  queryClient.setQueryData<NotificationData>(notificationsKey, (data) =>
    data ? mapItems(data, (items) => items.filter((item) => item.seq > upTo)) : data,
  );
}

/** 지우다 실패한 알림을 제자리(순번 순서)에 되돌린다 */
export function restoreNotification(queryClient: QueryClient, item: NotificationItem) {
  queryClient.setQueryData<NotificationData>(notificationsKey, (data) => {
    if (!data || data.pages.length === 0) return data;
    const target = data.pages.findIndex((page) => {
      const last = page.items.at(-1);
      return !last || last.seq < item.seq;
    });
    const at = target === -1 ? data.pages.length - 1 : target;
    return {
      ...data,
      pages: data.pages.map((page, index) =>
        index === at ? { ...page, items: [...page.items, item].sort((a, b) => b.seq - a.seq) } : page,
      ),
    };
  });
}
