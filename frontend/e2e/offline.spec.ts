import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';

// 인터넷이 끊겼을 때의 띠가 상단 바를 가리지 않는다. DESIGN.md 9번 "오류"(띠), 6번 "상단 바"(PR 34 리뷰)

const MOBILE = { width: 375, height: 812 };
const DESKTOP = { width: 1280, height: 800 };

async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('요소를 찾지 못했다');
  return box;
}

async function mockTeams(page: Page) {
  await page.route('**/api/teams', (route) => route.fulfill({ json: [{ id: 7, name: '블랙홀', myRole: 'LEADER' }] }));
  await page.route('**/api/join-requests/me', (route) => route.fulfill({ json: [] }));
}

/** 인터넷을 끊고 스크롤해서, 띠가 화면 맨 위에 붙는 상황을 만든다 */
async function goOfflineAndScroll(page: Page) {
  // 스크롤할 수 있도록 껍데기를 길게 만든다(상단 바 아래에 붙는 띠는 껍데기 안에서 붙는다)
  await page.evaluate(() => {
    const column = document.querySelector<HTMLElement>('[data-testid="content-column"]');
    if (column) column.style.minHeight = '3000px';
    // sticky인 상단 바는 부모(화면 영역) 안에서만 붙어 있으므로, 화면 영역도 길게 만든다
    const screen = column?.firstElementChild as HTMLElement | null;
    if (screen) screen.style.minHeight = '3000px';
  });
  await page.context().setOffline(true);
  const banner = page.getByText('인터넷 연결이 끊겼어요');
  await expect(banner).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 600));
  await page.waitForTimeout(200);
  return banner;
}

test.describe('휴대폰(375px)', () => {
  test.use({ viewport: MOBILE });

  test('팀 바꾸기 상단 바가 있는 화면: 끊긴 채 스크롤해도 띠가 상단 바 아래에 있고 팀 바꾸기를 누를 수 있다', async ({
    page,
  }) => {
    await mockTeams(page);
    await page.goto('/teams/7/schedules');
    const bar = page.getByTestId('team-bar');
    await expect(bar).toBeVisible();
    const banner = await goOfflineAndScroll(page);
    const barBox = await boxOf(bar);
    const bannerBox = await boxOf(banner);
    expect(bannerBox.y).toBeGreaterThanOrEqual(barBox.y + barBox.height - 1);
    // 버튼 가운데를 누르면 띠가 아니라 팀 바꾸기가 눌린다
    const button = await boxOf(bar.getByRole('button'));
    await page.mouse.click(button.x + button.width / 2, button.y + button.height / 2);
    await expect(page.getByRole('dialog', { name: '팀 바꾸기' })).toBeVisible();
  });

  test('하위 화면의 상단 바가 있는 화면: 끊긴 채 스크롤해도 띠가 그 아래에 있고 뒤로 버튼을 누를 수 있다', async ({
    page,
  }) => {
    await mockTeams(page);
    await page.goto('/teams/new');
    const header = page.getByTestId('page-header');
    await expect(header).toBeVisible();
    const banner = await goOfflineAndScroll(page);
    const headerBox = await boxOf(header);
    const bannerBox = await boxOf(banner);
    expect(bannerBox.y).toBeGreaterThanOrEqual(headerBox.y + headerBox.height - 1);
    const back = await boxOf(header.getByRole('button', { name: '뒤로' }));
    await page.mouse.click(back.x + back.width / 2, back.y + back.height / 2);
    await expect(page).not.toHaveURL(/\/teams\/new$/);
  });
});

test.describe('PC(1280px)', () => {
  test.use({ viewport: DESKTOP });

  test('하위 화면: 띠가 위쪽 가로 바와 하위 화면 상단 바 아래에 있다', async ({ page }) => {
    await mockTeams(page);
    await page.goto('/teams/new');
    const header = page.getByTestId('page-header');
    await expect(header).toBeVisible();
    const banner = await goOfflineAndScroll(page);
    const topBar = await boxOf(page.getByTestId('top-bar'));
    const headerBox = await boxOf(header);
    const bannerBox = await boxOf(banner);
    expect(headerBox.y).toBeGreaterThanOrEqual(topBar.y + topBar.height - 1);
    expect(bannerBox.y).toBeGreaterThanOrEqual(headerBox.y + headerBox.height - 1);
  });
});
