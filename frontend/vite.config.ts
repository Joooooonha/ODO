/// <reference types="vitest/config" />
import { readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// 로컬 개발에서는 API와 로그인 주소를 백엔드(./gradlew bootTestRun)로 넘긴다.
// 화면과 API가 같은 주소가 되어 CORS 설정 없이 갱신 토큰 쿠키(ODO_RT)가 그대로 동작한다.
const BACKEND = process.env.ODO_BACKEND_URL ?? 'http://localhost:8080';

// 서비스 워커가 앱 화면으로 바꾸면 안 되는 주소. 서버가 처리하는 페이지 이동이다(12_Account_spec.md의 로그인).
const SERVER_PATHS = [/^\/api\//, /^\/oauth2\//, /^\/login\/oauth2\//];

// 앱 화면을 열지 못할 때 Capacitor가 여는 페이지(capacitor.config.ts의 errorPath).
// 옛 WebView에서도 열려야 해서 변환하지 않고 그대로 넣는다. public/에 두면 웹 빌드에도 들어간다
const openFailedPage: Plugin = {
  name: 'odo-open-failed-page',
  generateBundle() {
    const source = readFileSync(new URL('./src/platform/open-failed.html', import.meta.url), 'utf8');
    this.emitFile({ type: 'asset', fileName: 'open-failed.html', source });
  },
};

// 부품 확인 화면(/dev/components)을 넣을지. 개발 서버와 브라우저 테스트 빌드(VITE_COMPONENT_GALLERY=true)에만 넣는다.
// 빌드할 때 값이 true나 false로 박혀, 운영 빌드에서는 그 화면 코드가 통째로 빠진다(src/dev/gallery.ts)
//
// 앱 빌드(--mode app)는 같은 화면을 Capacitor 앱에 넣으려고 dist-app/에 따로 만든다(15_MobileApp_spec.md "웹과 앱의 코드 나누기").
// 화면 파일이 이미 앱 안에 있고, 옛 화면이 캐시에 남으면 앱을 업데이트해도 바뀌지 않을 수 있어 PWA를 넣지 않는다.
export default defineConfig(({ command, mode }) => {
  const nativeApp = mode === 'app';
  return {
    define: {
      __COMPONENT_GALLERY__: JSON.stringify(
        !nativeApp && (command === 'serve' || process.env.VITE_COMPONENT_GALLERY === 'true'),
      ),
      __NATIVE_APP__: JSON.stringify(nativeApp),
    },
    build: { outDir: nativeApp ? 'dist-app' : 'dist' },
    plugins: [
      react(),
      nativeApp && openFailedPage,
      !nativeApp &&
        VitePWA({
          // 새 버전을 바로 적용하지 않는다. 새 서비스 워커는 열린 화면이 모두 닫힌 뒤, 다음에 앱을 열 때 적용된다.
          // 바로 새로 고치면 올리는 중인 영상이 끊기기 때문이다(00_ServiceOverview_spec.md "프론트엔드").
          registerType: 'prompt',
          injectRegister: 'script',
          includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
          manifest: {
            name: 'ODO',
            short_name: 'ODO',
            description: '댄스 동아리 연습팀의 공연 준비',
            lang: 'ko',
            start_url: '/',
            scope: '/',
            display: 'standalone',
            // 첫 화면(회색 바탕)에 맞춘다. 화면마다의 상태 표시줄 색은 앱이 theme-color로 바꾼다(DESIGN.md 7번)
            background_color: '#F5F5F5',
            theme_color: '#F5F5F5',
            icons: [
              { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
              { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
              { src: '/pwa-512x512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
            ],
          },
          workbox: {
            // 앱 껍데기만 미리 받아 둔다. 글꼴 조각은 필요한 것만 받으므로 미리 받지 않는다.
            globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}'],
            navigateFallback: '/index.html',
            navigateFallbackDenylist: SERVER_PATHS,
            // API 응답과 영상(R2)은 캐시하지 않는다. 받아 온 글꼴 조각만 캐시한다(DESIGN.md 3번).
            runtimeCaching: [
              {
                urlPattern: ({ sameOrigin, url }) => sameOrigin && url.pathname.endsWith('.woff2'),
                handler: 'CacheFirst',
                options: {
                  cacheName: 'odo-fonts',
                  expiration: { maxEntries: 200, maxAgeSeconds: 60 * 60 * 24 * 365 },
                },
              },
            ],
          },
        }),
    ],
    server: {
      proxy: {
        '/api': { target: BACKEND, changeOrigin: false },
        '/oauth2': { target: BACKEND, changeOrigin: false },
        '/login/oauth2': { target: BACKEND, changeOrigin: false },
      },
    },
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.ts'],
      include: ['src/**/*.test.{ts,tsx}'],
    },
  };
});
