import { useSyncExternalStore } from 'react';

/**
 * 재생 위치를 화면 여러 곳(코멘트 버튼, 스레드 강조)이 함께 읽는 작은 저장소.
 * 플레이어가 위치를 알릴 때마다 상세 화면 전체를 다시 그리지 않고, 읽는 곳만 값이 바뀔 때 다시 그린다.
 */
export interface PlayerClock {
  get: () => number;
  set: (seconds: number) => void;
  subscribe: (listener: () => void) => () => void;
}

export function createPlayerClock(): PlayerClock {
  let time = 0;
  const listeners = new Set<() => void>();
  return {
    get: () => time,
    set(seconds) {
      if (seconds === time) return;
      time = seconds;
      listeners.forEach((listener) => listener());
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** 지금 재생 위치의 초(소수점 아래 버림). 초가 바뀔 때만 다시 그린다 */
export function useClockSecond(clock: PlayerClock): number {
  return useSyncExternalStore(clock.subscribe, () => Math.floor(clock.get()));
}

/** 플레이어를 밖에서 움직일 때 쓴다 */
export interface PlayerHandle {
  seekTo: (seconds: number) => void;
  pause: () => void;
}
