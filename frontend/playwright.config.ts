import { defineConfig, devices } from '@playwright/test';

// 빌드한 결과물(서비스 워커 포함)을 띄워 실제 브라우저로 확인한다. 백엔드 없이 돈다.
const PORT = 4173;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: 'ko-KR',
    timezoneId: 'Asia/Seoul',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    // 프록시 대상(백엔드)을 아무도 듣지 않는 주소로 고정한다. 로컬에 백엔드가 떠 있으면 그 백엔드가 카카오나 개발 서버(5173)로
    // 되돌려 보내 PWA 테스트(카카오 주소는 서버로 간다)의 결과가 달라지기 때문이다. 브라우저 테스트는 API를 모두 흉내 낸다.
    command: `ODO_BACKEND_URL=http://127.0.0.1:9 VITE_COMPONENT_GALLERY=true node_modules/.bin/vite build && ODO_BACKEND_URL=http://127.0.0.1:9 node_modules/.bin/vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
