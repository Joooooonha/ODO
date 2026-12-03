import { useEffect, useState } from 'react';

/** 지금 시각. 열어 둔 동안 남은 시간 표시가 바뀌도록 일정 간격(기본 1분)마다 갱신한다 */
export function useNow(intervalMs = 60_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}
