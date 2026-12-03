import { useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import styles from './videoPlayer.module.css';

/** 화면에서 이보다 가까운 점은 하나로 합친다. DESIGN.md 6번 "영상 플레이어"의 시점 표시 */
const MERGE_PX = 12;
/** 누른 곳에서 좌우 이만큼 안의 가장 가까운 점을 누른 것으로 본다 */
const PRESS_PX = 22;

export interface MarkerThread {
  id: number;
  position: number;
}

interface MarkerGroup {
  /** 합친 점의 시점과 스레드는 첫 스레드다 */
  position: number;
  firstThreadId: number;
  count: number;
}

interface VideoMarkersProps {
  threads: MarkerThread[];
  /** 영상 길이(초). 알기 전에는 점을 그리지 않는다 */
  duration: number;
  onPress: (threadId: number, position: number) => void;
}

/**
 * 진행 막대 위의 점 줄(높이 44px). 스레드가 있는 시점마다 점을 찍고, 가까운 점은 하나로 합쳐 위에 개수를 쓴다.
 * 점은 보조 표시라 화면 읽기 프로그램에는 숨긴다(스레드는 목록에서 읽힌다).
 */
export function VideoMarkers({ threads, duration, onPress }: VideoMarkersProps) {
  const row = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  useLayoutEffect(() => {
    const node = row.current;
    if (!node) return;
    const measure = () => setWidth(node.getBoundingClientRect().width);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [duration]);

  const groups = useMemo(() => {
    if (duration <= 0 || width <= 0) return [];
    const xOf = (position: number) => (Math.min(position, duration) / duration) * width;
    const result: (MarkerGroup & { x: number })[] = [];
    for (const thread of threads) {
      const x = xOf(thread.position);
      const last = result[result.length - 1];
      if (last && x - last.x < MERGE_PX) last.count += 1;
      else result.push({ position: thread.position, firstThreadId: thread.id, count: 1, x });
    }
    return result;
  }, [threads, duration, width]);

  function press(event: MouseEvent<HTMLDivElement>) {
    const left = event.currentTarget.getBoundingClientRect().left;
    const x = event.clientX - left;
    let nearest: (typeof groups)[number] | null = null;
    let nearestGap = Infinity;
    for (const group of groups) {
      const gap = Math.abs(group.x - x);
      if (gap <= PRESS_PX && gap < nearestGap) {
        nearest = group;
        nearestGap = gap;
      }
    }
    if (nearest) onPress(nearest.firstThreadId, nearest.position);
  }

  return (
    // 점은 보조 표시이고 같은 일을 목록의 스레드로 키보드와 화면 읽기 프로그램에서 할 수 있다
    <div ref={row} data-testid="marker-row" aria-hidden="true" className={styles.markerRow} onClick={press}>
      {groups.map((group) => (
        <span
          key={group.firstThreadId}
          data-testid="marker"
          data-position={group.position}
          data-count={group.count}
          className={styles.marker}
          style={{ left: `${(Math.min(group.position, duration) / duration) * 100}%` }}
        >
          {group.count > 1 && <span className={styles.markerCount}>{group.count}</span>}
        </span>
      ))}
    </div>
  );
}
