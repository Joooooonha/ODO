import { createParser } from 'eventsource-parser';
import { getAccessToken, refreshSession } from '../auth/session';
import { serverUrl } from '../platform/serverUrl';
import type { NotificationItem } from './notificationApi';

// 알림 실시간 연결(SSE). 11_Notification_spec.md "실시간 연결", 구현 쪽 "화면 쪽에 알릴 것".
// 이벤트 글자 해석은 eventsource-parser가 하고, 연결, 다시 연결, Last-Event-ID, reset 처리는 여기서 한다.
// 브라우저의 EventSource는 Authorization 헤더를 못 붙여서 fetch로 읽는다.

const STREAM_URL = '/api/notifications/stream';
/** 서버가 간격을 알려 주기 전에 쓰는 값 */
const DEFAULT_RETRY_MS = 3_000;
/** 간격에 더하는 무작위 대기의 최대값. 서버가 재시작돼도 모든 기기가 한꺼번에 몰리지 않게 한다 */
const JITTER_MS = 1_000;
/** 연결을 열지 못할 때의 첫 재시도 간격과 상한(두 배씩 늘린다) */
const FIRST_FAILURE_RETRY_MS = 500;
const MAX_FAILURE_RETRY_MS = 30_000;

export interface NotificationStreamOptions {
  signal: AbortSignal;
  /** 처음 연결할 때 보낼 순번(목록 맨 위. 알림이 없으면 0) */
  startSeq: number;
  onNotification: (item: NotificationItem) => void;
  /** reset을 받았다. 목록을 처음부터 다시 읽고, 새 맨 위 순번을 돌려준다 */
  onReset: () => Promise<number>;
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const timer = setTimeout(done, ms);
    function done() {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    }
    signal.addEventListener('abort', done);
  });
}

/** 연결 하나를 읽는다. 서버가 닫거나 reset을 받으면 끝난다 */
async function readStream(
  body: ReadableStream<Uint8Array>,
  handlers: { onNotification: (item: NotificationItem) => void; onRetry: (ms: number) => void },
): Promise<'closed' | 'reset'> {
  let reset = false;
  const parser = createParser({
    onRetry: handlers.onRetry,
    onEvent(event) {
      if (event.event === 'reset') {
        reset = true;
        return;
      }
      if (event.event !== 'notification') return;
      try {
        handlers.onNotification(JSON.parse(event.data) as NotificationItem);
      } catch {
        // 읽을 수 없는 알림은 건너뛴다
      }
    },
  });
  const reader = body.getReader();
  // 한글은 청크 경계에서 잘릴 수 있어, 남은 바이트를 이어 붙여 읽는다(stream: true)
  const decoder = new TextDecoder();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return 'closed';
      parser.feed(decoder.decode(value, { stream: true }));
      if (reset) {
        await reader.cancel().catch(() => {});
        return 'reset';
      }
    }
  } finally {
    reader.releaseLock();
  }
}

/**
 * 연결을 유지한다. 닫히면 서버가 알려 준 간격(없으면 3초)에 무작위 대기를 더해 다시 연결하고, 마지막으로 받은 순번을 보낸다.
 * 접근 토큰이 만료돼 거절(401)되면 갱신하고 바로 다시 연결한다(갱신이 막혀 있으면 간격을 늘려 가며 기다린다). signal이 끝나면 멈춘다.
 */
export async function runNotificationStream({ signal, startSeq, onNotification, onReset }: NotificationStreamOptions) {
  let lastSeq = startSeq;
  let retryMs = DEFAULT_RETRY_MS;
  let failures = 0;

  while (!signal.aborted) {
    let wait: number;
    try {
      const response = await fetch(serverUrl(STREAM_URL), {
        headers: {
          Authorization: `Bearer ${getAccessToken() ?? ''}`,
          Accept: 'text/event-stream',
          'Last-Event-ID': String(lastSeq),
        },
        signal,
      });
      if (response.status === 401) {
        const refreshed = await refreshSession();
        if (refreshed.kind === 'unavailable') {
          // 갱신이 막혀 있는데 바로 다시 연결하면 연결과 갱신이 쉬지 않고 오간다. 연결 실패처럼 간격을 늘린다
          wait = Math.min(FIRST_FAILURE_RETRY_MS * 2 ** failures, MAX_FAILURE_RETRY_MS);
          failures += 1;
        } else {
          failures = 0;
          wait = 0;
        }
      } else if (!response.ok || !response.body) {
        wait = Math.min(FIRST_FAILURE_RETRY_MS * 2 ** failures, MAX_FAILURE_RETRY_MS);
        failures += 1;
      } else {
        failures = 0;
        const ended = await readStream(response.body, {
          onRetry: (ms) => {
            retryMs = ms;
          },
          onNotification: (item) => {
            // 이미 가진 순번의 알림은 무시한다(다시 연결할 때 겹쳐 올 수 있다)
            if (item.seq <= lastSeq) return;
            lastSeq = item.seq;
            onNotification(item);
          },
        });
        wait = retryMs;
        if (ended === 'reset') lastSeq = await onReset();
      }
    } catch {
      if (signal.aborted) return;
      wait = Math.min(FIRST_FAILURE_RETRY_MS * 2 ** failures, MAX_FAILURE_RETRY_MS);
      failures += 1;
    }
    await sleep(wait + (wait > 0 ? Math.random() * JITTER_MS : 0), signal);
  }
}
