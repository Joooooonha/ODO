import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';

// 참여자 목록과 연습실 화면의 모양. 03_Schedule_spec.md "참여자 목록", "연습실 목록", "연습실 상세", "연습실 등록과 수정",
// DESIGN.md 6번 "목록 행", "시트와 대화상자", "버튼", "화면 바탕과 묶음 영역", 11번(누르는 영역 44px)

async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('요소를 찾지 못했다');
  return box;
}

const ROOM = {
  id: 3,
  teamId: 7,
  name: '합정 A룸',
  address: '서울 마포구 양화로 100',
  password: '1234*',
  rentalFee: 15000,
  memo: '정수기 있음',
  createdAt: '2026-11-01T05:00:00Z',
  updatedAt: '2026-11-01T05:00:00Z',
};

async function mock(page: Page) {
  await page.route('**/api/teams/7', (route) =>
    route.fulfill({ json: { id: 7, name: '블랙홀', description: null, leaderName: '박준하', myRole: 'LEADER' } }),
  );
  await page.route('**/api/schedules/12', (route) =>
    route.fulfill({
      json: {
        id: 12,
        teamId: 7,
        type: 'PRACTICE',
        title: '정기 연습',
        startAt: '2030-11-28T10:00:00Z',
        durationMinutes: 120,
        endAt: '2030-11-28T12:00:00Z',
        status: 'UPCOMING',
        practiceRoom: null,
        memo: null,
        votingEnabled: true,
        voteDeadline: '2030-11-27T10:00:00Z',
        votingClosed: false,
        capacity: 8,
        confirmedCount: 1,
        requiredCount: 1,
        myStatus: 'OPTIONAL',
        myVote: null,
        createdAt: '2026-11-20T05:00:00Z',
        updatedAt: '2026-11-20T05:00:00Z',
      },
    }),
  );
  await page.route('**/api/schedules/12/participants', (route) =>
    route.fulfill({
      json: [
        { accountId: 42, name: '박준하', generation: 24, status: 'REQUIRED', vote: null },
        { accountId: 50, name: '김서연', generation: 23, status: 'OPTIONAL', vote: 'YES' },
        { accountId: 51, name: '이도윤', generation: null, status: 'OPTIONAL', vote: null },
      ],
    }),
  );
  await page.route('**/api/teams/7/practice-rooms', (route) =>
    route.fulfill({
      json: [
        { id: 3, name: '합정 A룸', address: '서울 마포구 양화로 100', rentalFee: 15000 },
        { id: 4, name: '신촌 B룸', address: null, rentalFee: null },
        { id: 5, name: '홍대 C룸', address: '서울 마포구 어울마당로 1', rentalFee: 20000 },
        { id: 6, name: '강남 D룸', address: '서울 강남구 테헤란로 1', rentalFee: null },
        { id: 7, name: '건대 E룸', address: null, rentalFee: 10000 },
      ],
    }),
  );
  await page.route('**/api/practice-rooms/3', (route) => route.fulfill({ json: ROOM }));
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

  test('참여자 행은 높이 56px 이상이고 오른쪽 끝에 꺾쇠가 있다. 묶음은 흰색, 화면 바탕은 회색이다', async ({
    page,
  }) => {
    await mock(page);
    await page.goto('/teams/7/schedules/12/participants');
    const row = page.getByRole('button', { name: /24기 박준하/ });
    await expect(row).toBeVisible();
    const box = await boxOf(row);
    expect(box.height).toBeGreaterThanOrEqual(56);
    const chevron = await boxOf(row.getByTestId('row-chevron'));
    expect(chevron.x).toBeGreaterThan(box.x + box.width - 40);
    await expect(page.getByRole('region', { name: /^필수/ })).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await expect(page.locator('[data-background="gray"]')).toHaveCSS('background-color', 'rgb(245, 245, 245)');
  });

  test('상태 바꾸기 시트는 화면 아래에 붙어 좌우를 채우고, 선택 행은 높이 56px 이상, 주요 버튼은 높이 48px이다', async ({
    page,
  }) => {
    await mock(page);
    await page.goto('/teams/7/schedules/12/participants');
    await page.getByRole('button', { name: /23기 김서연/ }).click();
    const sheet = page.getByRole('dialog', { name: '23기 김서연' });
    await expect(sheet.getByTestId('status-option').first()).toBeVisible();
    await expect(sheet).toHaveCSS('transform', 'none'); // 올라오는 움직임이 끝날 때까지 기다린다
    const box = await boxOf(sheet);
    expect(Math.round(box.x)).toBe(0);
    expect(Math.round(box.width)).toBe(375);
    expect(Math.round(box.y + box.height)).toBe(812);
    for (const option of await sheet.getByTestId('status-option').all()) {
      expect((await boxOf(option)).height).toBeGreaterThanOrEqual(56);
    }
    expect(Math.round((await boxOf(sheet.getByRole('button', { name: '상태 바꾸기' }))).height)).toBe(48);
  });

  test('연습실 목록은 연습실마다 흰 묶음이고, 묶음 사이가 벌어져 있으며, 행은 높이 56px 이상이다', async ({ page }) => {
    await mock(page);
    await page.goto('/teams/7/practice-rooms');
    const rows = page.getByTestId('practice-room');
    await expect(rows.first()).toBeVisible();
    const first = await boxOf(rows.nth(0));
    const second = await boxOf(rows.nth(1));
    expect(first.height).toBeGreaterThanOrEqual(56);
    expect(second.y).toBeGreaterThan(first.y + first.height);
    await expect(rows.first().locator('xpath=ancestor::section[1]')).toHaveCSS(
      'background-color',
      'rgb(255, 255, 255)',
    );
    await expect(page.locator('[data-background="gray"]')).toHaveCSS('background-color', 'rgb(245, 245, 245)');
  });

  test('연습실 목록의 아래 고정 버튼은 좌우 여백 안을 채우고 높이 48px이며, 마지막 묶음을 가리지 않는다', async ({
    page,
  }) => {
    await mock(page);
    await page.goto('/teams/7/practice-rooms');
    const bar = page.getByTestId('bottom-action');
    const button = bar.getByRole('link', { name: '연습실 등록' });
    await expect(button).toBeVisible();
    const buttonBox = await boxOf(button);
    expect(Math.round(buttonBox.x)).toBe(16);
    expect(Math.round(buttonBox.width)).toBe(375 - 32);
    expect(Math.round(buttonBox.height)).toBe(48);
    const last = page.getByTestId('practice-room').last();
    await last.scrollIntoViewIfNeeded();
    const lastBox = await boxOf(last);
    expect(lastBox.y + lastBox.height).toBeLessThanOrEqual((await boxOf(bar)).y);
  });

  test('연습실 상세의 이름은 묶음 밖 큰 제목이고, 정보 묶음은 흰색이며 "복사"와 "지도에서 열기"가 오른쪽에 있다', async ({
    page,
  }) => {
    await mock(page);
    await page.goto('/teams/7/practice-rooms/3');
    const title = await boxOf(page.getByRole('heading', { level: 1, name: '합정 A룸' }));
    const info = page.getByRole('region', { name: '정보' });
    const infoBox = await boxOf(info);
    expect(title.y + title.height).toBeLessThanOrEqual(infoBox.y);
    await expect(info).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    for (const name of ['복사', '지도에서 열기']) {
      const button = await boxOf(page.getByRole('button', { name }));
      expect(button.height).toBeGreaterThanOrEqual(40);
      expect(button.x + button.width).toBeGreaterThan(infoBox.x + infoBox.width - 24);
    }
  });

  test('연습실 등록의 입력칸은 높이 44px 이상이고, 아래 고정 버튼은 마지막 칸을 가리지 않는다', async ({ page }) => {
    await mock(page);
    await page.goto('/teams/7/practice-rooms/new');
    expect((await boxOf(page.getByRole('textbox', { name: '이름' }))).height).toBeGreaterThanOrEqual(44);
    const bar = page.getByTestId('bottom-action');
    const button = await boxOf(bar.getByRole('button', { name: '등록' }));
    expect(Math.round(button.x)).toBe(16);
    expect(Math.round(button.width)).toBe(375 - 32);
    expect(Math.round(button.height)).toBe(48);
    const memo = page.getByRole('textbox', { name: '메모' });
    await memo.scrollIntoViewIfNeeded();
    const memoBox = await boxOf(memo);
    expect(memoBox.y + memoBox.height).toBeLessThanOrEqual((await boxOf(bar)).y);
  });
});

test.describe('PC(1280px)', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('연습실 목록은 가운데 열(640px 이하) 안에 있고, 상태 바꾸기 시트는 가운데 대화상자로 뜬다', async ({ page }) => {
    await mock(page);
    await page.goto('/teams/7/practice-rooms');
    const row = await boxOf(page.getByTestId('practice-room').first());
    expect(row.width).toBeLessThanOrEqual(640);
    await page.goto('/teams/7/schedules/12/participants');
    await page.getByRole('button', { name: /23기 김서연/ }).click();
    const dialog = page.getByRole('dialog', { name: '23기 김서연' });
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveCSS('transform', 'none');
    const box = await boxOf(dialog);
    expect(box.width).toBeLessThanOrEqual(480);
    expect(Math.abs(box.x + box.width / 2 - 640)).toBeLessThanOrEqual(2);
  });
});
