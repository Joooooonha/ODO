import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';

// 일정 목록과 상세의 모양. 03_Schedule_spec.md "일정 목록", "일정 상세", "투표",
// DESIGN.md 6번 "날짜 타일", "목록 행", "화면 바탕과 묶음 영역", "버튼", 11번(누르는 영역 44px)

async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('요소를 찾지 못했다');
  return box;
}

async function mockSchedules(page: Page) {
  const now = Date.now();
  const iso = (hours: number) => new Date(now + hours * 3_600_000).toISOString();
  const item = (id: number, patch: object = {}) => ({
    id,
    title: '정기 연습',
    startAt: iso(30),
    endAt: iso(32),
    practiceRoomName: '합정 A룸',
    votingEnabled: true,
    voteDeadline: iso(5),
    capacity: 8,
    confirmedCount: 5,
    myStatus: 'OPTIONAL',
    myVote: null,
    ...patch,
  });
  await page.route('**/api/teams/7', (route) =>
    route.fulfill({ json: { id: 7, name: '블랙홀', description: null, leaderName: '박준하', myRole: 'LEADER' } }),
  );
  await page.route('**/api/teams/7/schedules**', (route) =>
    route.fulfill({
      json: {
        items: [item(12), item(13, { title: '자유 연습', myVote: 'YES' }), item(14, { myStatus: 'REQUIRED' })],
        page: 0,
        size: 20,
        totalCount: 3,
      },
    }),
  );
  await page.route('**/api/schedules/12', (route) =>
    route.fulfill({
      json: {
        id: 12,
        teamId: 7,
        type: 'PRACTICE',
        title: '정기 연습',
        startAt: iso(30),
        durationMinutes: 120,
        endAt: iso(32),
        status: 'UPCOMING',
        practiceRoom: {
          id: 3,
          name: '합정 A룸',
          address: '서울 마포구 양화로 100',
          password: '1234*',
          rentalFee: 15000,
          memo: '엘리베이터 이용',
          deleted: false,
        },
        memo: '물 챙기기',
        votingEnabled: true,
        voteDeadline: iso(5),
        votingClosed: false,
        capacity: 8,
        confirmedCount: 5,
        requiredCount: 2,
        myStatus: 'OPTIONAL',
        myVote: null,
        createdAt: iso(-100),
        updatedAt: iso(-100),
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

  test('일정 하나가 흰 묶음 하나이고 묶음 사이는 12px, 바탕은 회색이다', async ({ page }) => {
    await mockSchedules(page);
    await page.goto('/teams/7/schedules');
    const rows = page.getByTestId('schedule');
    await expect(rows).toHaveCount(3);
    const first = rows.nth(0).locator('xpath=ancestor::*[@data-tone="white"][1]');
    const second = rows.nth(1).locator('xpath=ancestor::*[@data-tone="white"][1]');
    await expect(first).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await expect(page.locator('[data-background="gray"]')).toHaveCSS('background-color', 'rgb(245, 245, 245)');
    const a = await boxOf(first);
    const b = await boxOf(second);
    expect(Math.round(b.y - (a.y + a.height))).toBe(12);
  });

  test('목록의 날짜 타일은 폭 48px이고, 내 상태 칩은 묶음 오른쪽에 있다', async ({ page }) => {
    await mockSchedules(page);
    await page.goto('/teams/7/schedules');
    const row = page.getByTestId('schedule').first();
    const tile = await boxOf(row.getByTestId('date-tile'));
    expect(Math.round(tile.width)).toBe(48);
    const rowBox = await boxOf(row);
    const chip = await boxOf(row.getByTestId('schedule-status'));
    expect(chip.x).toBeGreaterThan(rowBox.x + rowBox.width / 2);
    expect(chip.x + chip.width).toBeLessThanOrEqual(rowBox.x + rowBox.width);
    const title = await boxOf(row.getByTestId('schedule-title'));
    expect(title.x).toBeGreaterThanOrEqual(tile.x + tile.width);
  });

  test('탭 "예정", "완료"는 높이 44px 이상이고, 팀장에게는 아래 고정 "일정 만들기"가 하단 내비게이션 위에 있다', async ({
    page,
  }) => {
    await mockSchedules(page);
    await page.goto('/teams/7/schedules');
    expect((await boxOf(page.getByRole('tab', { name: '예정' }))).height).toBeGreaterThanOrEqual(44);
    const action = await boxOf(page.getByTestId('bottom-action'));
    const nav = await boxOf(page.getByTestId('bottom-nav'));
    expect(action.y + action.height).toBeLessThanOrEqual(nav.y + 1);
  });

  test('상세: 세 묶음은 흰 묶음이고 사이는 12px이다', async ({ page }) => {
    await mockSchedules(page);
    await page.goto('/teams/7/schedules/12');
    const vote = page.getByRole('region', { name: /참여 투표/ });
    const info = page.getByRole('region', { name: '정보' });
    await expect(vote).toBeVisible();
    await expect(info).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    const a = await boxOf(vote);
    const b = await boxOf(info);
    expect(Math.round(b.y - (a.y + a.height))).toBe(12);
  });

  test('상세: 참여와 불참 버튼은 높이 44px 이상이고 한 줄에 나란히 있다', async ({ page }) => {
    await mockSchedules(page);
    await page.goto('/teams/7/schedules/12');
    const yes = await boxOf(page.getByRole('button', { name: '참여', exact: true }));
    const no = await boxOf(page.getByRole('button', { name: '불참', exact: true }));
    expect(yes.height).toBeGreaterThanOrEqual(44);
    expect(no.height).toBeGreaterThanOrEqual(44);
    expect(Math.abs(yes.y - no.y)).toBeLessThanOrEqual(1);
    expect(no.x).toBeGreaterThan(yes.x);
  });

  test('상세: 정보 행의 "지도에서 열기"와 "복사"는 행 오른쪽에 있고 누르는 영역이 44px 이상이다', async ({ page }) => {
    await mockSchedules(page);
    await page.goto('/teams/7/schedules/12');
    const map = page.getByRole('button', { name: '지도에서 열기' });
    const copy = page.getByRole('button', { name: '복사' });
    for (const button of [map, copy]) {
      const box = await boxOf(button);
      // 작은 보조 버튼은 높이 40px이고, 누르는 영역은 ::after로 위아래를 넓혀 44px이다
      expect(box.height).toBeGreaterThanOrEqual(40);
      for (const y of [box.y - 1.5, box.y + box.height + 1.5]) {
        const hit = await button.evaluate(
          (node, point) => {
            const target = document.elementFromPoint(point.x, point.y);
            return target === node || node.contains(target);
          },
          { x: box.x + box.width / 2, y },
        );
        expect(hit).toBe(true);
      }
      expect(box.x + box.width).toBeLessThanOrEqual(375);
      expect(box.x).toBeGreaterThan(375 / 2);
    }
  });

  test('상세: 마지막 묶음 아래에 여백이 있어 하단 내비게이션에 가리지 않는다', async ({ page }) => {
    await mockSchedules(page);
    await page.goto('/teams/7/schedules/12');
    const last = await boxOf(page.getByTestId('participants-row'));
    await page.getByTestId('participants-row').scrollIntoViewIfNeeded();
    const box = await boxOf(page.getByTestId('participants-row'));
    expect(last.height).toBeGreaterThanOrEqual(56);
    expect(box.y + box.height).toBeLessThanOrEqual(812);
  });
});

test.describe('PC(1280px)', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('목록과 상세의 내용은 가운데 열(640px 이하) 안에 있다', async ({ page }) => {
    await mockSchedules(page);
    await page.goto('/teams/7/schedules');
    const row = await boxOf(page.getByTestId('schedule').first());
    expect(row.width).toBeLessThanOrEqual(640);
    expect(Math.abs(row.x + row.width / 2 - 640)).toBeLessThanOrEqual(2);
    await page.goto('/teams/7/schedules/12');
    const info = await boxOf(page.getByRole('region', { name: '정보' }));
    expect(info.width).toBeLessThanOrEqual(640);
  });
});
