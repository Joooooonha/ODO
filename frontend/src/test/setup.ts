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
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));

afterEach(() => {
  cleanup();
  server.resetHandlers();
  resetSession();
  localStorage.clear();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

afterAll(() => server.close());
