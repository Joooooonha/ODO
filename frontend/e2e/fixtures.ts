import { test as base } from '@playwright/test';

export { expect, type Page } from '@playwright/test';

// 실제 앱은 로그인을 요구한다. 브라우저 테스트는 백엔드 없이 돌므로, 앱을 열 때의 갱신과 팀 목록을 흉내 낸다.
// 실제 카카오 로그인이나 운영 코드의 테스트용 로그인 API는 쓰지 않고, 테스트에서만 만든 토큰을 쓴다
// (00_ServiceOverview_spec.md "프론트엔드").

function base64url(value: object): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

/** 테스트에서만 만드는 접근 토큰. 서명은 가짜다(프론트는 본문의 sub만 읽는다) */
function testAccessToken(accountId: number): string {
  const now = Math.floor(Date.now() / 1000);
  return [
    base64url({ alg: 'HS256', typ: 'JWT' }),
    base64url({ sub: String(accountId), iat: now, exp: now + 1800 }),
    'test-signature',
  ].join('.');
}

export const TEST_TEAMS = [{ id: 7, name: '블랙홀', myRole: 'LEADER' }];

export const test = base.extend({
  page: async ({ page }, use) => {
    await page.route('**/api/auth/refresh', (route) =>
      route.fulfill({ json: { accessToken: testAccessToken(42), expiresIn: 1800 } }),
    );
    await page.route('**/api/teams', (route) => route.fulfill({ json: TEST_TEAMS }));
    await use(page);
  },
});
