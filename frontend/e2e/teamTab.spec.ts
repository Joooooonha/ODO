import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';

// 팀 탭의 모양. 02_TeamSpace_spec.md "팀 탭", DESIGN.md 6번 "화면 바탕과 묶음 영역", 11번 "터치 영역"

const MOBILE = { width: 375, height: 812 };

async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('요소를 찾지 못했다');
  return box;
}

async function mockTeam(page: Page) {
  await page.route('**/api/me', (route) => route.fulfill({ json: { id: 42, name: '박준하' } }));
  await page.route('**/api/teams/7', (route) =>
    route.fulfill({
      json: { id: 7, name: '블랙홀', description: '매주 화목 연습해요', leaderName: '박준하', myRole: 'LEADER' },
    }),
  );
  await page.route('**/api/teams/7/members', (route) =>
    route.fulfill({
      json: [
        { accountId: 42, name: '박준하', generation: 24, role: 'LEADER' },
        { accountId: 50, name: '김서연', generation: 23, role: 'MEMBER' },
      ],
    }),
  );
  await page.route('**/api/teams/7/join-requests', (route) =>
    route.fulfill({
      json: [{ requestId: 31, accountId: 51, name: '김지수', generation: 25, requestedAt: new Date().toISOString() }],
    }),
  );
  await page.route('**/api/teams/7/invite-code', (route) =>
    route.fulfill({ json: { inviteCode: 'q1w2e3r4t5y6u7i8o9p0asdfghjklzxcvbnm1234567890' } }),
  );
  await page.route('**/api/teams/7/practice-rooms', (route) => route.fulfill({ json: [] }));
}

test.describe('휴대폰(375px)', () => {
  test.use({ viewport: MOBILE });

  test('묶음은 회색 바탕 위의 흰 묶음이고, 묶음 사이는 12px이며 모서리는 12px이다', async ({ page }) => {
    await mockTeam(page);
    await page.goto('/teams/7');
    const info = page.getByRole('region', { name: '팀 정보' });
    const requests = page.getByRole('region', { name: /입장 요청/ });
    await expect(info).toBeVisible();
    await expect(requests).toBeVisible();
    await expect(info).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await expect(info).toHaveCSS('border-top-left-radius', '12px');
    const first = await boxOf(info);
    const second = await boxOf(requests);
    expect(Math.round(second.y - (first.y + first.height))).toBe(12);
    await expect(page.locator('[data-background="gray"]')).toBeVisible();
  });

  test('긴 초대 링크도 묶음 밖으로 넘치지 않는다', async ({ page }) => {
    await mockTeam(page);
    await page.goto('/teams/7');
    const group = page.getByRole('region', { name: '초대 링크' });
    await expect(group).toBeVisible();
    const copy = await boxOf(group.getByRole('button', { name: '복사' }));
    const box = await boxOf(group);
    expect(copy.x + copy.width).toBeLessThanOrEqual(box.x + box.width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(MOBILE.width);
  });

  test('승인과 거절은 작은 버튼(높이 40px 이상)이고 서로 8px 이상 떨어져 있다', async ({ page }) => {
    await mockTeam(page);
    await page.goto('/teams/7');
    for (const name of ['김지수 승인', '김지수 거절']) {
      const box = await boxOf(page.getByRole('button', { name }));
      expect(box.height).toBeGreaterThanOrEqual(40);
    }
    const approve = await boxOf(page.getByRole('button', { name: '김지수 승인' }));
    const reject = await boxOf(page.getByRole('button', { name: '김지수 거절' }));
    // 누를 수 있는 것 사이는 8px 이상 띄운다
    expect(Math.abs(approve.x - (reject.x + reject.width))).toBeGreaterThanOrEqual(8);
  });

  test('팀원 묶음은 아래 하단 내비게이션에 가리지 않고 끝까지 스크롤된다', async ({ page }) => {
    await mockTeam(page);
    await page.goto('/teams/7');
    await expect(page.getByRole('region', { name: '내 정보' })).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const info = await boxOf(page.getByRole('region', { name: '내 정보' }));
    const nav = await boxOf(page.getByTestId('bottom-nav'));
    expect(info.y + info.height).toBeLessThanOrEqual(nav.y);
  });
});
