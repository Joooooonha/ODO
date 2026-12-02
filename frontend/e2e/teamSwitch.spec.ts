import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';

// 팀 바꾸기의 모양. 02_TeamSpace_spec.md "팀 바꾸기 시트", DESIGN.md 6번 "상단 바", "팀 바꾸기 자리", "시트와 대화상자"

const MOBILE = { width: 375, height: 812 };
const DESKTOP = { width: 1280, height: 800 };

async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('요소를 찾지 못했다');
  return box;
}

async function mockTeams(page: Page) {
  await page.route('**/api/teams', (route) =>
    route.fulfill({
      json: [
        { id: 7, name: '블랙홀', myRole: 'LEADER' },
        { id: 9, name: '브레이킹 크루', myRole: 'MEMBER' },
      ],
    }),
  );
  await page.route('**/api/join-requests/me', (route) => route.fulfill({ json: [] }));
}

test.describe('휴대폰(375px)', () => {
  test.use({ viewport: MOBILE });

  test('상단 바는 높이 56px로 맨 위에 붙어 있고, 스크롤해도 그 자리에 있으며, 화면 바탕과 같은 색이다', async ({
    page,
  }) => {
    await mockTeams(page);
    await page.goto('/teams/7/schedules');
    const bar = page.getByTestId('team-bar');
    await expect(bar).toBeVisible();
    const box = await boxOf(bar);
    expect(Math.round(box.height)).toBe(56);
    expect(Math.round(box.y)).toBe(0);
    expect(Math.round(box.width)).toBe(MOBILE.width);
    await expect(bar).toHaveCSS('background-color', 'rgb(245, 245, 245)'); // 회색 바탕 화면(일정)
    await page.evaluate(() => {
      document.body.style.minHeight = '3000px';
      window.scrollTo(0, 600);
    });
    expect(Math.round((await boxOf(bar)).y)).toBe(0);
    await expect(bar).toHaveCSS('border-bottom-color', 'rgb(229, 229, 229)');
  });

  test('PC 위쪽 바는 보이지 않고, 상단 바의 팀 이름은 한 줄에 말줄임으로 줄인다', async ({ page }) => {
    await page.route('**/api/teams', (route) =>
      route.fulfill({ json: [{ id: 7, name: '아주아주아주아주아주아주아주아주 긴 팀 이름입니다', myRole: 'LEADER' }] }),
    );
    await page.route('**/api/join-requests/me', (route) => route.fulfill({ json: [] }));
    await page.goto('/teams/7/schedules');
    await expect(page.getByTestId('top-bar')).toBeHidden();
    const name = page.getByTestId('team-bar').locator('span').first();
    await expect(name).toHaveCSS('text-overflow', 'ellipsis');
    await expect(name).toHaveCSS('white-space', 'nowrap');
    const bar = await boxOf(page.getByTestId('team-bar'));
    const button = await boxOf(page.getByTestId('team-bar').getByRole('button', { name: /팀 바꾸기, 지금/ }));
    expect(button.x + button.width).toBeLessThanOrEqual(bar.x + bar.width);
  });

  test('팀 이름을 누르면 시트가 아래에서 올라오고, 팀을 고르면 같은 탭의 새 팀 화면으로 간다', async ({ page }) => {
    await mockTeams(page);
    await page.goto('/teams/7/performances');
    await page.getByTestId('team-bar').getByRole('button', { name: '팀 바꾸기, 지금 블랙홀' }).click();
    const sheet = page.getByRole('dialog', { name: '팀 바꾸기' });
    await expect(sheet).toBeVisible();
    await expect(sheet).toHaveCSS('transform', 'none');
    const box = await boxOf(sheet);
    expect(Math.round(box.y + box.height)).toBe(MOBILE.height);
    expect(Math.round(box.width)).toBe(MOBILE.width);
    await sheet.getByRole('button', { name: /브레이킹 크루/ }).click();
    await expect(page).toHaveURL(/\/teams\/9\/performances$/);
    await expect(sheet).toHaveCount(0);
    await expect(
      page.getByTestId('team-bar').getByRole('button', { name: '팀 바꾸기, 지금 브레이킹 크루' }),
    ).toBeVisible();
  });

  test('홈에는 상단 바가 없다', async ({ page }) => {
    await mockTeams(page);
    // 아무것도 안 그려서 통과하는 것이 아님을 확인한다: 최상위 화면에는 상단 바가 있다
    await page.goto('/teams/7/schedules');
    await expect(page.getByTestId('team-bar')).toBeVisible();
    await page.goto('/');
    await expect(page.getByTestId('bottom-nav')).toBeVisible();
    await expect(page.getByTestId('team-bar')).toHaveCount(0);
  });
});

test.describe('PC(1280px)', () => {
  test.use({ viewport: DESKTOP });

  test('휴대폰 상단 바는 보이지 않는다', async ({ page }) => {
    await mockTeams(page);
    await page.goto('/teams/7/schedules');
    // 휴대폰 상단 바는 DOM에 있되 화면 너비로 숨긴다(없어서 통과하는 것이 아님을 개수로 확인한다)
    await expect(page.getByTestId('team-bar')).toHaveCount(1);
    await expect(page.getByTestId('team-bar')).toBeHidden();
    await expect(page.getByTestId('team-bar')).toHaveCSS('display', 'none');
    await expect(page.getByTestId('top-bar')).toBeVisible();
  });

  test('위쪽 바의 팀 이름 아래에 팝오버가 뜨고, 팀을 고르면 닫힌다', async ({ page }) => {
    await mockTeams(page);
    await page.goto('/teams/7/schedules');
    const trigger = page.getByTestId('top-bar').getByRole('button', { name: '팀 바꾸기, 지금 블랙홀' });
    await trigger.click();
    const popover = page.getByTestId('team-switch-popover');
    await expect(popover).toBeVisible();
    const triggerBox = await boxOf(trigger);
    const box = await boxOf(popover);
    expect(box.y).toBeGreaterThanOrEqual(triggerBox.y + triggerBox.height);
    expect(box.y - (triggerBox.y + triggerBox.height)).toBeLessThanOrEqual(12);
    expect(Math.abs(box.x - triggerBox.x)).toBeLessThanOrEqual(8);
    expect(box.width).toBeGreaterThanOrEqual(240);
    await popover.getByRole('button', { name: /브레이킹 크루/ }).click();
    await expect(page).toHaveURL(/\/teams\/9\/schedules$/);
    await expect(popover).toHaveCount(0);
  });
});
