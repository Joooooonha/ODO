import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

/**
 * 알림 연결은 로그인한 모든 화면에서 돌아, 알림을 다루지 않는 테스트도 알림 요청을 보낸다.
 * 그 요청이 "처리기 없음" 오류로 쌓이지 않도록 빈 알림함을 기본으로 둔다. 알림 테스트는 notificationServer가 덮어쓴다
 */
const defaultNotificationHandlers = [
  http.get('/api/notifications', () => HttpResponse.json({ items: [], nextCursor: null })),
  http.get('/api/notifications/unseen', () => HttpResponse.json({ hasNew: false })),
  http.put('/api/notifications/opened', () => new HttpResponse(null, { status: 204 })),
  http.get(
    '/api/notifications/stream',
    () => new HttpResponse('retry: 600000\n\n', { headers: { 'Content-Type': 'text/event-stream' } }),
  ),
];

/** 앱은 켤 때마다 버전을 확인한다. 버전을 다루지 않는 앱 테스트는 업데이트가 필요 없는 것으로 둔다(appVersion.test.tsx가 덮어쓴다) */
const defaultAppVersionHandler = http.get('https://odostudio.site/api/app/version-check', () =>
  HttpResponse.json({ updateRequired: false, storeUrl: null }),
);

/** 테스트에서 API를 흉내 내는 서버. 테스트마다 server.use(...)로 응답을 정한다 */
export const server = setupServer(...defaultNotificationHandlers, defaultAppVersionHandler);
