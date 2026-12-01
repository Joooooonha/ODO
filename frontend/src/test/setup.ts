import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterAll, afterEach, beforeAll } from 'vitest';
import { resetSession } from '../auth/session';
import { server } from './server';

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
});

afterAll(() => server.close());
