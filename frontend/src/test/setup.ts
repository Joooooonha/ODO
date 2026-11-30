import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// jsdom에는 스크롤이 없다. 라우터의 스크롤 위치 복원이 부르므로 빈 함수로 둔다
window.scrollTo = () => {};

afterEach(() => {
  cleanup();
});
