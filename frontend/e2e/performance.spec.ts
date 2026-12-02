import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';

// 공연 화면의 모양. 06_Performance_spec.md 화면 섹션, DESIGN.md 6번(목록 행, 묶음, 화면 안 탭, 체크박스), 7번, 11번

const MOBILE = { width: 375, height: 812 };
const DESKTOP = { width: 1280, height: 800 };

async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('요소를 찾지 못했다');
  return box;
}

async function mockPerformance(page: Page, role: 'LEADER' | 'MEMBER' = 'LEADER') {
  await page.route('**/api/teams', (route) => route.fulfill({ json: [{ id: 7, name: '블랙홀', myRole: role }] }));
  await page.route('**/api/teams/7', (route) =>
    route.fulfill({ json: { id: 7, name: '블랙홀', description: null, leaderName: '박준하', myRole: role } }),
  );
  await page.route('**/api/join-requests/me', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/teams/7/performances', (route) =>
    route.fulfill({
      json: [
        { id: 3, name: '2026 정기공연', description: '12월 20일 학생회관', myRole: 'DIRECTOR' },
        { id: 4, name: '쇼케이스', description: null, myRole: 'MEMBER' },
      ],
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
  await page.route('**/api/performances/3', (route) =>
    route.fulfill({
      json: { id: 3, teamId: 7, name: '2026 정기공연', description: '12월 20일 학생회관', myRole: 'DIRECTOR' },
    }),
  );
}

test.describe('휴대폰(375px)', () => {
  test.use({ viewport: MOBILE });

  test('공연 목록: 공연마다 흰 묶음 하나, 묶음 사이 12px, 이름 타일은 48px 정사각형(모서리 12px)이다', async ({
    page,
  }) => {
    await mockPerformance(page);
    await page.goto('/teams/7/performances');
    const first = page.getByRole('link', { name: /2026 정기공연/ });
    const second = page.getByRole('link', { name: /쇼케이스/ });
    await expect(first).toBeVisible();
    const a = await boxOf(first.locator('xpath=ancestor::*[@data-tone][1]'));
    const b = await boxOf(second.locator('xpath=ancestor::*[@data-tone][1]'));
    expect(Math.round(b.y - (a.y + a.height))).toBe(12);
    await expect(first.locator('xpath=ancestor::*[@data-tone][1]')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    const tile = first.getByTestId('performance-tile');
    const tileBox = await boxOf(tile);
    expect(Math.round(tileBox.width)).toBe(48);
    expect(Math.round(tileBox.height)).toBe(48);
    await expect(tile).toHaveCSS('border-top-left-radius', '12px');
  });

  test('공연 목록: 큰 제목 "공연"은 상단 바 아래에 있다', async ({ page }) => {
    await mockPerformance(page);
    await page.goto('/teams/7/performances');
    // 공연 묶음이 그려진 뒤의 배치를 본다(제목만 있는 준비 중 화면에서는 통과하지 않는다)
    const firstRow = page.getByRole('link', { name: /2026 정기공연/ });
    await expect(firstRow).toBeVisible();
    const heading = await boxOf(page.getByRole('heading', { level: 1, name: '공연' }));
    const bar = await boxOf(page.getByTestId('team-bar'));
    const row = await boxOf(firstRow);
    expect(heading.y).toBeGreaterThanOrEqual(bar.y + bar.height);
    expect(row.y).toBeGreaterThanOrEqual(heading.y + heading.height);
  });

  test('공연 목록: 팀장의 "공연 만들기"는 하단 내비게이션 바로 위 12px에 좌우 여백 안을 채운다', async ({ page }) => {
    await mockPerformance(page);
    await page.goto('/teams/7/performances');
    const box = await boxOf(page.getByRole('link', { name: '공연 만들기' }));
    expect(Math.round(MOBILE.height - (box.y + box.height))).toBe(56 + 12);
    expect(Math.round(box.width)).toBe(MOBILE.width - 32);
  });

  test('공연 만들기: 체크박스의 누르는 영역은 44px 이상이고, 마지막 팀원이 아래 고정 버튼에 가리지 않는다', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 600 });
    await mockPerformance(page);
    await page.goto('/teams/7/performances/new');
    const listed = page.getByRole('checkbox', { name: '23기 김서연 명단에 넣기' });
    await expect(listed).toBeVisible();
    const box = await boxOf(listed);
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const bar = await boxOf(page.getByTestId('bottom-action'));
    const last = await boxOf(page.getByText('23기 김서연'));
    expect(last.y + last.height).toBeLessThanOrEqual(bar.y);
  });

  test('공연 상세: 상단 바 오른쪽 끝에 더 보기, 그 아래에 탭 줄과 선택된 탭 표시가 있다', async ({ page }) => {
    await mockPerformance(page);
    await page.goto('/teams/7/performances/3/videos');
    const header = page.getByTestId('page-header');
    await expect(header).toBeVisible();
    const headerBox = await boxOf(header);
    const more = await boxOf(header.getByRole('button', { name: '더 보기' }));
    expect(Math.round(more.x + more.width)).toBeGreaterThanOrEqual(MOBILE.width - 16);
    const tabs = page.getByRole('navigation', { name: '공연 메뉴' });
    expect((await boxOf(tabs)).y).toBeGreaterThanOrEqual(headerBox.y + headerBox.height);
    const current = tabs.getByRole('link', { name: '영상' });
    await expect(current).toHaveCSS('border-bottom-width', '2px');
    await expect(tabs.getByRole('link', { name: '곡' })).toHaveCSS('border-bottom-color', 'rgba(0, 0, 0, 0)');
    expect(Math.round((await boxOf(current)).height)).toBeGreaterThanOrEqual(44);
  });

  test('공연 상세: 긴 공연 이름은 한 줄에 말줄임으로 줄이고 더 보기를 밀어내지 않는다', async ({ page }) => {
    await mockPerformance(page);
    await page.route('**/api/performances/3', (route) =>
      route.fulfill({
        json: {
          id: 3,
          teamId: 7,
          name: '아주아주아주아주아주아주아주아주아주아주아주 긴 공연 이름입니다',
          description: null,
          myRole: 'DIRECTOR',
        },
      }),
    );
    await page.goto('/teams/7/performances/3/videos');
    const title = page.getByRole('heading', { level: 1 });
    await expect(title).toHaveCSS('text-overflow', 'ellipsis');
    await expect(title).toHaveCSS('white-space', 'nowrap');
    const more = await boxOf(page.getByTestId('page-header').getByRole('button', { name: '더 보기' }));
    expect(more.x + more.width).toBeLessThanOrEqual(MOBILE.width);
  });
});

test.describe('PC(1280px)', () => {
  test.use({ viewport: DESKTOP });

  test('공연 목록: 팀장의 "공연 만들기"는 내용 열 맨 위 오른쪽 끝에 둔다', async ({ page }) => {
    await mockPerformance(page);
    await page.goto('/teams/7/performances');
    const button = await boxOf(page.getByRole('link', { name: '공연 만들기' }));
    const column = await boxOf(page.getByTestId('content-column'));
    const first = await boxOf(page.getByRole('link', { name: /2026 정기공연/ }));
    expect(button.y).toBeLessThan(first.y);
    expect(Math.round(button.x + button.width)).toBe(Math.round(column.x + column.width));
  });

  test('공연 상세: 더 보기는 팝오버로 열린다', async ({ page }) => {
    await mockPerformance(page);
    await page.goto('/teams/7/performances/3/videos');
    const more = page.getByTestId('page-header').getByRole('button', { name: '더 보기' });
    await more.click();
    const menu = page.getByRole('menu');
    await expect(menu).toBeVisible();
    await expect(menu.getByRole('menuitem', { name: '공연 수정' })).toBeVisible();
  });
});
