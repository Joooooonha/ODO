import { create } from 'zustand';

/** 앱 전체가 읽는 알림 상태: 새 알림 점 */
export const useNotificationStore = create<{ hasNew: boolean }>()(() => ({ hasNew: false }));

export const setHasNew = (hasNew: boolean) => useNotificationStore.setState({ hasNew });
