import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';

// 첫 화면의 모양. 01_Home_spec.md "화면별 구성", DESIGN.md 6번 "날짜 타일", "목록 행", "화면 바탕과 묶음 영역", 11번(누르는 영역)

async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('요소를 찾지 못했다');
  return box;
}

async function mockHome(page: Page) {
  const now = Date.now();
  const iso = (hours: number) => new Date(now + hours * 3_600_000).toISOString();
  await page.route('**/api/home', (route) =>
    route.fulfill({
      json: {
        nextSchedule: {
          teamId: 7,
          teamName: '블랙홀',
          scheduleId: 12,
          title: '정기 연습',
          startAt: iso(30),
          endAt: iso(32),
          practiceRoomName: '합정 A룸',
          myStatus: 'OPTIONAL',
          myVote: 'YES',
        },
        pendingVotes: [{ teamId: 7, teamName: '블랙홀', scheduleId: 15, title: '주말 연습', voteDeadline: iso(5) }],
        unwatchedVideos: [
          {
            teamId: 7,
            teamName: '블랙홀',
            performanceId: 3,
            performanceName: '정기 공연',
            videoId: 31,
            title: '1절 동선',
            songName: 'Hype Boy',
            uploadedAt: iso(-1),
          },
        ],
      },
    }),
  );
  await page.route('**/api/notifications**', (route) =>
    route.request().url().endsWith('/stream')
      ? route.fulfill({ status: 200, contentType: 'text/event-stream', body: 'retry: 600000\n\n' })
      : route.request().url().endsWith('/unseen')
        ? route.fulfill({ json: { hasNew: false } })
        : route.fulfill({ json: { items: [], nextCursor: null } }),
  );
}

test.describe('휴대폰(375px)', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test('두 묶음은 회색 바탕 위의 흰 묶음이고 사이는 12px이다', async ({ page }) => {
    await mockHome(page);
    await page.goto('/');
    const next = page.getByRole('region', { name: '다음 일정' });
    const todo = page.getByRole('region', { name: /아직 하지 않은 일/ });
    await expect(next).toBeVisible();
    await expect(next).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await expect(todo).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await expect(page.locator('[data-background="gray"]')).toHaveCSS('background-color', 'rgb(245, 245, 245)');
    const nextBox = await boxOf(next);
    const todoBox = await boxOf(todo);
    expect(Math.round(todoBox.y - (nextBox.y + nextBox.height))).toBe(12);
  });

  test('날짜 타일은 폭 56px이고, 일정 글은 타일 오른쪽에 있다', async ({ page }) => {
    await mockHome(page);
    await page.goto('/');
    const tile = page.getByTestId('date-tile');
    await expect(tile).toBeVisible();
    const tileBox = await boxOf(tile);
    expect(Math.round(tileBox.width)).toBe(56);
    const title = await boxOf(page.getByTestId('next-title'));
    expect(title.x).toBeGreaterThanOrEqual(tileBox.x + tileBox.width);
    // 내 상태 칩은 팀 이름과 같은 줄 오른쪽 끝에 있다
    const team = await boxOf(page.getByTestId('next-team'));
    const chip = await boxOf(page.getByTestId('next-status'));
    expect(Math.abs(team.y + team.height / 2 - (chip.y + chip.height / 2))).toBeLessThanOrEqual(6);
    expect(chip.x).toBeGreaterThan(team.x + team.width);
  });

  test('할 일 행은 높이 56px 이상이고, 종류 아이콘 원은 40px이며, 오른쪽 열은 행 오른쪽 끝에 붙는다', async ({
    page,
  }) => {
    await mockHome(page);
    await page.goto('/');
    const rows = page.getByTestId('todo');
    await expect(rows).toHaveCount(2);
    for (let i = 0; i < 2; i += 1) {
      const row = rows.nth(i);
      const rowBox = await boxOf(row);
      expect(rowBox.height).toBeGreaterThanOrEqual(56);
      const icon = await boxOf(row.getByTestId('kind-icon'));
      expect(Math.round(icon.width)).toBe(40);
      const trailing = await boxOf(row.getByTestId('todo-trailing'));
      expect(trailing.x).toBeGreaterThan(rowBox.x + rowBox.width / 2);
      expect(trailing.x + trailing.width).toBeLessThanOrEqual(rowBox.x + rowBox.width);
    }
  });

  test('투표 마감은 두 줄이고, 24시간 안이면 경고색이다', async ({ page }) => {
    await mockHome(page);
    await page.goto('/');
    const deadline = page.getByTestId('deadline');
    await expect(deadline).toBeVisible();
    const when = await boxOf(deadline.getByTestId('deadline-when'));
    const label = await boxOf(deadline.getByTestId('deadline-label'));
    expect(label.y).toBeGreaterThanOrEqual(when.y + when.height - 1);
    await expect(deadline).toHaveCSS('color', 'rgb(138, 90, 0)');
  });

  test('하단 내비게이션의 "홈"이 선택되어 있고 마지막 행이 내비게이션에 가리지 않는다', async ({ page }) => {
    await mockHome(page);
    await page.goto('/');
    const nav = page.getByTestId('bottom-nav');
    await expect(nav.getByRole('link', { name: '홈' })).toHaveAttribute('aria-current', 'page');
    await page.getByTestId('todo').last().scrollIntoViewIfNeeded();
    const last = await boxOf(page.getByTestId('todo').last());
    const navBox = await boxOf(nav);
    expect(last.y + last.height).toBeLessThanOrEqual(navBox.y);
  });
});

test.describe('PC(1280px)', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('내용은 가운데 열 안에 있고, 두 묶음이 같은 폭이다', async ({ page }) => {
    await mockHome(page);
    await page.goto('/');
    const next = await boxOf(page.getByRole('region', { name: '다음 일정' }));
    const todo = await boxOf(page.getByRole('region', { name: /아직 하지 않은 일/ }));
    expect(Math.round(next.width)).toBe(Math.round(todo.width));
    expect(next.width).toBeLessThanOrEqual(640);
    expect(Math.abs(next.x + next.width / 2 - 640)).toBeLessThanOrEqual(2);
  });
});
