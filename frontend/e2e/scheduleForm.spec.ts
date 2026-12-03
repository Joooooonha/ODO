import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';

// 일정 만들기 화면과 장소 고르기 시트의 모양. 03_Schedule_spec.md "일정 만들기", "연습실 고르기 시트",
// DESIGN.md 6번 "입력칸", "날짜와 시각 입력", "시트와 대화상자", "버튼", 11번(누르는 영역 44px)

async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('요소를 찾지 못했다');
  return box;
}

async function mockForm(page: Page) {
  await page.route('**/api/teams/7', (route) =>
    route.fulfill({ json: { id: 7, name: '블랙홀', description: null, leaderName: '박준하', myRole: 'LEADER' } }),
  );
  await page.route('**/api/teams/7/practice-rooms', (route) =>
    route.fulfill({
      json: [
        { id: 3, name: '합정 A룸', address: '서울 마포구 양화로 100', rentalFee: 15000 },
        { id: 4, name: '신촌 B룸', address: null, rentalFee: null },
      ],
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

  test('시작의 시와 분 고르기 칸은 한 줄에 나란히 있고, 입력칸 높이는 44px 이상이다', async ({ page }) => {
    await mockForm(page);
    await page.goto('/teams/7/schedules/new');
    const group = page.getByRole('group', { name: '시작' });
    const hour = await boxOf(group.getByRole('combobox', { name: '시' }));
    const minute = await boxOf(group.getByRole('combobox', { name: '분' }));
    expect(Math.abs(hour.y - minute.y)).toBeLessThanOrEqual(1);
    expect(minute.x).toBeGreaterThan(hour.x + hour.width - 1);
    expect(hour.height).toBeGreaterThanOrEqual(44);
    expect((await boxOf(page.getByLabel('날짜'))).height).toBeGreaterThanOrEqual(44);
  });

  test('장소와 필수 참여자 칸은 높이 56px 이상이고 오른쪽에 꺾쇠가 있다', async ({ page }) => {
    await mockForm(page);
    await page.goto('/teams/7/schedules/new');
    for (const name of [/^장소/, /^필수 참여자/]) {
      const row = page.getByRole('button', { name });
      const box = await boxOf(row);
      expect(box.height).toBeGreaterThanOrEqual(56);
      const chevron = await boxOf(row.locator('svg').last());
      expect(chevron.x).toBeGreaterThan(box.x + box.width - 40);
    }
  });

  test('아래 고정 버튼 "일정 만들기"는 화면 아래 흰 영역에 좌우 여백 안을 채우고, 마지막 칸을 가리지 않는다', async ({
    page,
  }) => {
    await mockForm(page);
    await page.goto('/teams/7/schedules/new');
    const bar = page.getByTestId('bottom-action');
    const button = bar.getByRole('button', { name: '일정 만들기' });
    const buttonBox = await boxOf(button);
    expect(Math.round(buttonBox.x)).toBe(16);
    expect(Math.round(buttonBox.width)).toBe(375 - 32);
    expect(Math.round(buttonBox.height)).toBe(48);
    await page.getByRole('button', { name: /^필수 참여자/ }).scrollIntoViewIfNeeded();
    const last = await boxOf(page.getByRole('button', { name: /^필수 참여자/ }));
    const barBox = await boxOf(bar);
    expect(last.y + last.height).toBeLessThanOrEqual(barBox.y);
  });

  test('장소 고르기 시트는 화면 아래에 붙어 좌우를 채우고, 연습실 행은 높이 56px 이상이다', async ({ page }) => {
    await mockForm(page);
    await page.goto('/teams/7/schedules/new');
    await page.getByRole('button', { name: /^장소/ }).click();
    const sheet = page.getByRole('dialog', { name: '장소 고르기' });
    await expect(sheet.getByText('합정 A룸')).toBeVisible();
    await expect(sheet).toHaveCSS('transform', 'none'); // 올라오는 움직임이 끝날 때까지 기다린다
    const box = await boxOf(sheet);
    expect(Math.round(box.x)).toBe(0);
    expect(Math.round(box.width)).toBe(375);
    expect(Math.round(box.y + box.height)).toBe(812);
    const row = await boxOf(sheet.getByTestId('room-option').nth(1));
    expect(row.height).toBeGreaterThanOrEqual(56);
  });
});

test.describe('PC(1280px)', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('입력 화면은 가운데 열(640px 이하) 안에 있고, 장소 고르기는 가운데 대화상자로 뜬다', async ({ page }) => {
    await mockForm(page);
    await page.goto('/teams/7/schedules/new');
    const title = await boxOf(page.getByRole('textbox', { name: '제목' }));
    expect(title.width).toBeLessThanOrEqual(640);
    await page.getByRole('button', { name: /^장소/ }).click();
    const dialog = page.getByRole('dialog', { name: '장소 고르기' });
    await expect(dialog).toBeVisible();
    const box = await boxOf(dialog);
    expect(box.width).toBeLessThanOrEqual(480);
    expect(Math.abs(box.x + box.width / 2 - 640)).toBeLessThanOrEqual(2);
  });
});
