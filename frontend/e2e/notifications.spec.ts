import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';

// 알림함의 모양. 11_Notification_spec.md "알림함", DESIGN.md 6번 "목록 행", "내비게이션"의 새 알림 점, 11번(누르는 영역 44px)

async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('요소를 찾지 못했다');
  return box;
}

const item = (seq: number, createdAt: string, name: string) => ({
  id: 900 + seq,
  seq,
  type: 'SCHEDULE_UPDATED',
  team: { id: 7, name: '블랙홀' },
  actor: { accountId: 50, name: '김서연' },
  target: { type: 'SCHEDULE', id: 55, name, deleted: false },
  detail: null,
  createdAt,
});

async function mockInbox(page: Page, hasNew = false) {
  const now = new Date();
  const iso = (hoursAgo: number) => new Date(now.getTime() - hoursAgo * 3_600_000).toISOString();
  await page.route('**/api/notifications?*', (route) =>
    route.fulfill({
      json: {
        items: [item(5, iso(1), '정기 연습'), item(4, iso(2), '정기 연습'), item(3, iso(30), '정기 연습')],
        nextCursor: null,
      },
    }),
  );
  await page.route('**/api/notifications', (route) =>
    route.request().method() === 'GET'
      ? route.fulfill({
          json: {
            items: [item(5, iso(1), '정기 연습'), item(4, iso(2), '정기 연습'), item(3, iso(30), '정기 연습')],
            nextCursor: null,
          },
        })
      : route.fulfill({ status: 204 }),
  );
  await page.route('**/api/notifications/unseen', (route) => route.fulfill({ json: { hasNew } }));
  await page.route('**/api/notifications/opened', (route) => route.fulfill({ status: 204 }));
  // 연결은 열어 두고(응답 하나로 끝내되 다시 연결은 한참 뒤로 미룬다) 화면에는 아무것도 보내지 않는다
  await page.route('**/api/notifications/stream', (route) =>
    route.fulfill({ status: 200, contentType: 'text/event-stream', body: 'retry: 600000\n\n' }),
  );
}

test.describe('휴대폰(375px)', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test('제목 "알림"과 "비우기"는 같은 줄이고, "비우기"는 오른쪽 끝에 있다', async ({ page }) => {
    await mockInbox(page);
    await page.goto('/notifications');
    const title = await boxOf(page.getByRole('heading', { level: 1, name: '알림' }));
    const clear = await boxOf(page.getByRole('button', { name: '비우기' }));
    expect(Math.abs(title.y + title.height / 2 - (clear.y + clear.height / 2))).toBeLessThanOrEqual(6);
    expect(clear.x).toBeGreaterThan(title.x + title.width);
    expect(clear.x + clear.width).toBeLessThanOrEqual(375);
    expect(clear.x + clear.width).toBeGreaterThan(375 - 40);
  });

  test('날짜 묶음은 흰 바탕이고 화면 바탕은 회색이다', async ({ page }) => {
    await mockInbox(page);
    await page.goto('/notifications');
    const group = page.getByTestId('notification-group').first();
    await expect(group).toBeVisible();
    await expect(group).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await expect(page.locator('[data-background="gray"]')).toHaveCSS('background-color', 'rgb(245, 245, 245)');
  });

  test('알림이 없어 내용이 짧아도 화면 맨 아래까지 회색이다', async ({ page }) => {
    await mockInbox(page);
    // 나중에 등록한 경로가 먼저 쓰인다
    await page.route('**/api/notifications', (route) =>
      route.request().method() === 'GET'
        ? route.fulfill({ json: { items: [], nextCursor: null } })
        : route.fulfill({ status: 204 }),
    );
    await page.goto('/notifications');
    await expect(page.getByRole('heading', { name: '알림이 없어요' })).toBeVisible();
    const shell = page.locator('[data-background="gray"]');
    const viewportHeight = page.viewportSize()!.height;
    const box = await boxOf(shell);
    expect(box.y + box.height).toBeGreaterThanOrEqual(viewportHeight);
    await expect(shell).toHaveCSS('background-color', 'rgb(245, 245, 245)');
  });

  test('행은 높이 56px 이상이고, 종류 아이콘 원은 40px, 지우기 버튼은 누르는 영역이 44px 이상이다', async ({
    page,
  }) => {
    await mockInbox(page);
    await page.goto('/notifications');
    const row = page.getByTestId('notification').first();
    await expect(row).toBeVisible();
    expect((await boxOf(row)).height).toBeGreaterThanOrEqual(56);
    const icon = await boxOf(row.getByTestId('kind-icon'));
    expect(Math.round(icon.width)).toBe(40);
    expect(Math.round(icon.height)).toBe(40);
    const remove = await boxOf(row.getByRole('button', { name: '알림 지우기' }));
    expect(remove.width).toBeGreaterThanOrEqual(44);
    expect(remove.height).toBeGreaterThanOrEqual(44);
    // 지우기 버튼은 행 오른쪽 끝이고, 아이콘은 왼쪽 끝이다
    const rowBox = await boxOf(row);
    expect(remove.x + remove.width).toBeLessThanOrEqual(rowBox.x + rowBox.width);
    expect(remove.x).toBeGreaterThan(rowBox.x + rowBox.width / 2);
    expect(icon.x).toBeLessThan(rowBox.x + 24);
  });

  test('새 알림 점은 하단 내비게이션 알림 아이콘의 오른쪽 위에 8px 로즈 레드 원으로 붙는다', async ({ page }) => {
    await mockInbox(page, true);
    await page.goto('/');
    const nav = page.getByTestId('bottom-nav');
    const dot = nav.getByTestId('new-dot');
    await expect(dot).toBeVisible();
    const dotBox = await boxOf(dot);
    expect(Math.round(dotBox.width)).toBe(8);
    expect(Math.round(dotBox.height)).toBe(8);
    await expect(dot).toHaveCSS('background-color', 'rgb(245, 20, 78)');
    await expect(dot).toHaveCSS('border-radius', '9999px');
    const icon = await boxOf(nav.getByRole('link', { name: /알림/ }).locator('svg'));
    expect(dotBox.x).toBeGreaterThan(icon.x + icon.width / 2);
    expect(dotBox.y).toBeLessThan(icon.y + icon.height / 2);
  });
});

test.describe('PC(1280px)', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('새 알림 점은 위쪽 바의 알림 아이콘 버튼 오른쪽 위에 붙고, 알림함에서는 버튼이 강조색이다', async ({ page }) => {
    await mockInbox(page, true);
    await page.goto('/');
    const bell = page.getByTestId('top-bar').getByRole('link', { name: /알림/ });
    const dot = bell.getByTestId('new-dot');
    await expect(dot).toBeVisible();
    const dotBox = await boxOf(dot);
    const bellBox = await boxOf(bell);
    expect(Math.round(dotBox.width)).toBe(8);
    expect(dotBox.x).toBeGreaterThan(bellBox.x + bellBox.width / 2);
    expect(dotBox.y).toBeLessThan(bellBox.y + bellBox.height / 2);
    await page.goto('/notifications');
    await expect(page.getByTestId('top-bar').getByRole('link', { name: /알림/ })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });
});
