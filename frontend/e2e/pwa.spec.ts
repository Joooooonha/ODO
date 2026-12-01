import { expect, test } from '@playwright/test';

// PWA: 00_ServiceOverview_spec.md "프론트엔드"(API 응답과 영상은 캐시하지 않는다), 12_Account_spec.md(로그인은 서버로 페이지를 이동한다)
// 빌드한 결과물(서비스 워커 포함)을 띄워서 확인한다.

test.describe('PWA', () => {
  test('홈 화면에 추가할 수 있는 manifest가 있다', async ({ page, request }) => {
    await page.goto('/');
    const href = await page.locator('link[rel="manifest"]').getAttribute('href');
    expect(href).toBeTruthy();

    const manifest = await (await request.get(href!)).json();
    expect(manifest.name).toBe('ODO');
    expect(manifest.short_name).toBe('ODO');
    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe('/');
    expect(manifest.lang).toBe('ko');
    const sizes = manifest.icons.map((icon: { sizes: string }) => icon.sizes);
    expect(sizes).toEqual(expect.arrayContaining(['192x192', '512x512']));
  });

  test.describe('서비스 워커가 화면을 맡은 뒤', () => {
    test.beforeEach(async ({ page }) => {
      await page.goto('/');
      await page.evaluate(async () => {
        await navigator.serviceWorker.ready;
      });
      await page.reload();
      expect(await page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
    });

    test('앱 화면 주소는 서비스 워커가 앱 껍데기로 바로 내준다', async ({ page }) => {
      const response = await page.goto('/teams/7/performances');
      expect(response?.fromServiceWorker()).toBe(true);
    });

    for (const path of ['/oauth2/authorization/kakao?redirect=%2F', '/login/oauth2/code/kakao?code=x&state=y']) {
      test(`로그인 주소 ${path}는 앱 껍데기로 바꾸지 않고 서버로 보낸다`, async ({ page }) => {
        const response = await page.goto(path);
        expect(response?.fromServiceWorker()).toBe(false);
      });
    }

    test('API 요청은 캐시하지 않고 매번 서버로 보낸다', async ({ page }) => {
      const responses: boolean[] = [];
      page.on('response', (res) => {
        if (new URL(res.url()).pathname === '/api/teams') responses.push(res.fromServiceWorker());
      });
      await page.evaluate(async () => {
        await fetch('/api/teams');
        await fetch('/api/teams');
      });
      expect(responses).toEqual([false, false]);
    });
  });
});
