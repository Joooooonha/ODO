/// <reference types="node" />
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, vi } from 'vitest';
import { resetSession } from '../auth/session';
import { server } from './server';

// 날짜와 시각은 기기 시간대와 상관없이 한국 시간으로 보여 준다(DESIGN.md 6번 "시점과 시각 표기").
// 한국 시간으로 고정했는지 확인하도록, 테스트는 기기 시간대를 미국 서부로 두고 돈다.
process.env.TZ = 'America/Los_Angeles';

// jsdom에는 스크롤이 없다. 라우터의 스크롤 위치 복원이 부르므로 빈 함수로 둔다
window.scrollTo = () => {};

// 흉내 내지 않은 API를 부르면 테스트를 실패시킨다
let restoreFetch = () => {};
beforeAll(() => {
  server.listen({ onUnhandledFrame: 'error' });
  restoreFetch = countFetches();
});

// 처리 중인 fetch를 센다. 화면을 정리하는 순간 막 출발한 요청이 다음 테스트의 처리기에 도착하지 않게 하려는 것이다.
// MSW가 요청을 알아채기 전에도 센다(fetch를 부르는 즉시 올라간다). 응답이 오면(긴 연결은 응답 머리가 오면) 내려간다
let inFlight = 0;

function countFetches() {
  const mswFetch = globalThis.fetch;
  globalThis.fetch = (async (...args: Parameters<typeof fetch>) => {
    inFlight += 1;
    try {
      return await mswFetch(...args);
    } finally {
      inFlight -= 1;
    }
  }) as typeof fetch;
  return () => {
    globalThis.fetch = mswFetch;
  };
}

async function settleRequests(timeoutMs = 1_000) {
  const deadline = Date.now() + timeoutMs;
  while (inFlight > 0 && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 5));
}

afterEach(async () => {
  cleanup();
  await settleRequests();
  server.resetHandlers();
  resetSession();
  localStorage.clear();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

afterAll(() => {
  restoreFetch();
  server.close();
});
