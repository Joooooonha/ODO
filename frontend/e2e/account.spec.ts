import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';

// 로그인, 이름 확인 화면의 모양. 12_Account_spec.md 화면 섹션, DESIGN.md 2번 "외부 브랜드 색", 3번 "크기 단계", 7번

const MOBILE = { width: 375, height: 812 };
const DESKTOP = { width: 1280, height: 800 };

async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('요소를 찾지 못했다');
  return box;
}

/** 로그인하지 않은 상태로 만든다 */
async function signedOut(page: Page) {
  await page.route('**/api/auth/refresh', (route) => route.fulfill({ status: 401, json: { code: 'REFRESH_FAILED' } }));
}

async function mockMe(page: Page) {
  await page.route('**/api/me', (route) => route.fulfill({ json: { id: 42, name: '박준하' } }));
}

test.describe('휴대폰(375px)', () => {
  test.use({ viewport: MOBILE });

  test('"ODO" 글자는 40px 굵기 800이다', async ({ page }) => {
    await signedOut(page);
    await page.goto('/login');
    const logo = page.getByRole('heading', { level: 1, name: 'ODO' });
    await expect(logo).toHaveCSS('font-size', '40px');
    await expect(logo).toHaveCSS('font-weight', '800');
  });

  test('카카오 로그인 버튼은 화면 아래에 좌우 여백 안을 채우고, 카카오 색, 모서리 12px, 높이 48px이다', async ({
    page,
  }) => {
    await signedOut(page);
    await page.goto('/login');
    const button = page.getByRole('link', { name: '카카오 로그인' });
    await expect(button).toHaveCSS('background-color', 'rgb(254, 229, 0)');
    await expect(button).toHaveCSS('border-top-left-radius', '12px');
    const box = await boxOf(button);
    expect(Math.round(box.height)).toBe(48);
    expect(Math.round(box.x)).toBe(16);
    expect(Math.round(box.width)).toBe(MOBILE.width - 32);
    expect(MOBILE.height - (box.y + box.height)).toBeLessThanOrEqual(16);
    await expect(page.getByTestId('bottom-nav')).toHaveCount(0);
  });

  test('카카오 로그인 버튼을 누르면 가려던 경로를 담아 서버의 로그인 주소로 페이지를 이동한다', async ({ page }) => {
    await signedOut(page);
    await page.route('**/oauth2/**', (route) => route.fulfill({ contentType: 'text/html', body: 'kakao' }));
    await page.goto('/login?next=%2Finvite%2Fabc123');
    await page.getByRole('link', { name: '카카오 로그인' }).click();
    await expect(page).toHaveURL(/\/oauth2\/authorization\/kakao\?redirect=%2Finvite%2Fabc123$/);
  });

  test('이름 확인의 "저장"은 화면 아래에 있고, "건너뛰기"는 그 아래에 있다', async ({ page }) => {
    await mockMe(page);
    await page.goto('/welcome');
    const save = await boxOf(page.getByRole('button', { name: '저장' }));
    const skip = await boxOf(page.getByRole('button', { name: '건너뛰기' }));
    expect(Math.round(save.width)).toBe(MOBILE.width - 32);
    expect(skip.y).toBeGreaterThanOrEqual(save.y + save.height);
    expect(MOBILE.height - (skip.y + skip.height)).toBeLessThanOrEqual(16);
    expect(skip.height).toBeGreaterThanOrEqual(44);
  });

  test('건너뛰기를 누를 때 next가 다른 사이트면 이 사이트의 홈에 남는다', async ({ page, baseURL }) => {
    await mockMe(page);
    await page.goto('/welcome?next=%2F%2Fexample.com');
    await page.getByRole('button', { name: '건너뛰기' }).click();
    await expect(page).toHaveURL(`${baseURL}/`);
  });
});

test.describe('PC(1280px)', () => {
  test.use({ viewport: DESKTOP });

  test('로그인 버튼은 고정하지 않고 내용 아래 640px 열 너비로 둔다', async ({ page }) => {
    await signedOut(page);
    await page.goto('/login');
    const button = await boxOf(page.getByRole('link', { name: '카카오 로그인' }));
    expect(Math.round(button.width)).toBe(640);
    expect(button.y + button.height).toBeLessThan(DESKTOP.height - 100);
  });
});
