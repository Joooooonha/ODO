import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';

// 팀에 들어오는 화면의 모양. 02_TeamSpace_spec.md 화면 섹션, DESIGN.md 6번 "상단 바", 7번 "휴대폰과 PC 대응"

const MOBILE = { width: 375, height: 812 };
const DESKTOP = { width: 1280, height: 800 };

async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('요소를 찾지 못했다');
  return box;
}

async function mockNoTeam(page: Page) {
  await page.route('**/api/teams', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/me', (route) => route.fulfill({ json: { id: 42, name: '박준하' } }));
  await page.route('**/api/join-requests/me', (route) => route.fulfill({ json: [] }));
}

async function mockInvite(page: Page) {
  await page.route('**/api/invites/abc123', (route) =>
    route.fulfill({
      json: {
        teamId: 9,
        teamName: '브레이킹 크루',
        leaderName: '김서연',
        description: '매주 화목 연습해요',
        myStatus: 'NONE',
        myRequestId: null,
      },
    }),
  );
}

test.describe('휴대폰(375px)', () => {
  test.use({ viewport: MOBILE });

  test('팀이 없을 때의 "팀 만들기"는 하단 내비게이션 바로 위 12px에 좌우 여백 안을 채운다', async ({ page }) => {
    await mockNoTeam(page);
    await page.goto('/teams');
    const box = await boxOf(page.getByRole('link', { name: '팀 만들기' }));
    expect(Math.round(MOBILE.height - (box.y + box.height))).toBe(56 + 12);
    expect(Math.round(box.width)).toBe(MOBILE.width - 32);
  });

  test('하위 화면의 상단 바는 높이 56px이고 맨 위에 붙어 있다', async ({ page }) => {
    await page.goto('/teams/new');
    const bar = page.getByTestId('page-header');
    expect(Math.round((await boxOf(bar)).height)).toBe(56);
    expect(Math.round((await boxOf(bar)).y)).toBe(0);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    expect(Math.round((await boxOf(bar)).y)).toBe(0);
  });

  test('팀 만들기의 아래 고정 버튼은 마지막 입력칸을 가리지 않는다', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 560 });
    await page.goto('/teams/new');
    const last = page.getByRole('textbox', { name: '내 기수 (선택)' });
    await expect(last).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const bar = await boxOf(page.getByTestId('bottom-action'));
    const input = await boxOf(last);
    expect(input.y + input.height).toBeLessThanOrEqual(bar.y);
  });

  test('초대 확인의 팀 소개는 줄바꿈을 유지해 보여 준다(PR 31 리뷰)', async ({ page }) => {
    await page.route('**/api/invites/abc123', (route) =>
      route.fulfill({
        json: {
          teamId: 9,
          teamName: '브레이킹 크루',
          leaderName: '김서연',
          description: '매주 화목 연습\n장소: 홍대 연습실\n준비물: 운동화',
          myStatus: 'NONE',
          myRequestId: null,
        },
      }),
    );
    await page.goto('/invite/abc123');
    const value = page.getByRole('definition').filter({ hasText: '홍대 연습실' });
    await expect(value).toHaveCSS('white-space', 'pre-line');
    const lineHeight = await value.evaluate((el) => parseFloat(getComputedStyle(el).lineHeight));
    expect((await boxOf(value)).height).toBeGreaterThanOrEqual(lineHeight * 3 - 1);
  });

  test('초대 확인은 흰 바탕이고 아래 고정 "입장 요청 보내기"가 있다', async ({ page }) => {
    await mockInvite(page);
    await page.goto('/invite/abc123');
    const box = await boxOf(page.getByRole('button', { name: '입장 요청 보내기' }));
    expect(MOBILE.height - (box.y + box.height)).toBeLessThanOrEqual(16);
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#FFFFFF');
  });
});

test.describe('PC(1280px)', () => {
  test.use({ viewport: DESKTOP });

  test('팀이 없을 때(회색 바탕)의 "팀 만들기"는 내용 열 맨 위 오른쪽 끝에 둔다', async ({ page }) => {
    await mockNoTeam(page);
    await page.goto('/teams');
    const button = await boxOf(page.getByRole('link', { name: '팀 만들기' }));
    const guide = await boxOf(page.getByRole('heading', { name: '아직 속한 팀이 없어요' }));
    const column = await boxOf(page.getByTestId('content-column'));
    expect(button.y).toBeLessThan(guide.y);
    expect(Math.round(button.x + button.width)).toBe(Math.round(column.x + column.width));
    expect(button.width).toBeLessThan(200);
  });

  test('팀 만들기의 상단 바는 PC 위쪽 바 아래, 내용 열 안에 있다', async ({ page }) => {
    await page.goto('/teams/new');
    const header = await boxOf(page.getByTestId('page-header'));
    const top = await boxOf(page.getByTestId('top-bar'));
    const column = await boxOf(page.getByTestId('content-column'));
    expect(header.y).toBeGreaterThanOrEqual(top.y + top.height);
    expect(header.x).toBeGreaterThanOrEqual(column.x - 8);
    expect(header.width).toBeLessThanOrEqual(column.width + 16);
  });
});
