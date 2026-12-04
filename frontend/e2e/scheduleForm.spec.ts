import AxeBuilder from '@axe-core/playwright';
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

  test('시작과 연습 시간의 다이얼 시트는 열이 한 줄에 있고, 칸과 행의 높이는 44px 이상이며 axe 위반이 없다', async ({
    page,
  }) => {
    await mockForm(page);
    await page.goto('/teams/7/schedules/new');
    expect((await boxOf(page.getByLabel('날짜'))).height).toBeGreaterThanOrEqual(44);
    const dials = [
      { trigger: page.getByRole('button', { name: /^시작/ }), title: '시작', columns: ['오전과 오후', '시', '분'] },
      { trigger: page.getByRole('button', { name: /^연습 시간/ }), title: '연습 시간', columns: ['시간', '분'] },
    ];
    for (const dial of dials) {
      expect((await boxOf(dial.trigger)).height).toBeGreaterThanOrEqual(44);
      await dial.trigger.click();
      const sheet = page.getByRole('dialog', { name: dial.title });
      await expect(sheet).toHaveCSS('transform', 'none');
      const boxes = [];
      for (const name of dial.columns) {
        const column = sheet.getByRole('listbox', { name, exact: true });
        const box = await boxOf(column);
        boxes.push(box);
        const selected = await boxOf(column.getByRole('option', { selected: true }));
        expect(selected.height).toBeGreaterThanOrEqual(44);
        // 열자마자 고른 행이 열의 한가운데에 있다
        expect(Math.abs(selected.y + selected.height / 2 - (box.y + box.height / 2))).toBeLessThanOrEqual(1);
      }
      for (let index = 1; index < boxes.length; index += 1) {
        expect(Math.abs(boxes[index]!.y - boxes[0]!.y)).toBeLessThanOrEqual(1);
        expect(boxes[index]!.x).toBeGreaterThan(boxes[index - 1]!.x + boxes[index - 1]!.width - 1);
      }
      const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      expect(axe.violations.map((v) => `${v.id}: ${v.nodes[0]?.html.slice(0, 100)}`)).toEqual([]);
      await sheet.getByRole('button', { name: '닫기' }).click();
      await expect(sheet).toBeHidden();
    }
  });

  test('다이얼을 스크롤하면 행에 맞춰 멈추고, 가운데 값이 선택된다', async ({ page }) => {
    await mockForm(page);
    await page.goto('/teams/7/schedules/new');
    await page.getByRole('button', { name: /^시작/ }).click();
    const sheet = page.getByRole('dialog', { name: '시작' });
    await expect(sheet).toHaveCSS('transform', 'none');
    const column = sheet.getByRole('listbox', { name: '시', exact: true });
    const selected = column.getByRole('option', { selected: true });
    await expect(selected).toHaveText('7시');
    const middle = async () => {
      const box = await boxOf(column);
      return box.y + box.height / 2;
    };
    // 행 높이(44px)의 배수가 아닌 만큼 민다
    await column.hover();
    await page.mouse.wheel(0, 100);
    await expect(selected).not.toHaveText('7시');
    await expect
      .poll(async () => {
        const box = await boxOf(selected);
        return Math.abs(box.y + box.height / 2 - (await middle()));
      })
      .toBeLessThanOrEqual(1);
  });

  test('끝나는 시각 안내는 연습 시간 칸과 겹치지 않는다', async ({ page }) => {
    await mockForm(page);
    await page.goto('/teams/7/schedules/new');
    await page.getByLabel('날짜').fill('2030-01-05');
    await page.getByRole('button', { name: /^시작/ }).click();
    await page.getByRole('dialog', { name: '시작' }).getByRole('button', { name: '확인' }).click();
    const field = await boxOf(page.getByRole('button', { name: /^연습 시간/ }));
    const hint = await boxOf(page.getByTestId('end-hint'));
    expect(hint.y).toBeGreaterThanOrEqual(field.y + field.height);
  });

  test('연습 시간에 오류가 뜨면 끝나는 시각 안내는 오류 아래 줄에, 칸의 왼쪽에 맞춰 있다', async ({ page }) => {
    await mockForm(page);
    await page.route('**/api/teams/7/schedules', (route) =>
      route.fulfill({ status: 400, json: { code: 'INVALID_DURATION', message: '연습 시간 오류' } }),
    );
    await page.goto('/teams/7/schedules/new');
    await page.getByRole('textbox', { name: '제목' }).fill('자유 연습');
    await page.getByLabel('날짜').fill('2030-01-05');
    await page.getByRole('button', { name: /^시작/ }).click();
    await page.getByRole('dialog', { name: '시작' }).getByRole('button', { name: '확인' }).click();
    await page.getByRole('button', { name: '일정 만들기' }).click();
    const error = await boxOf(
      page.getByRole('alert').filter({ hasText: '끝나는 시각이 지금 이후가 되게 골라 주세요' }),
    );
    const field = await boxOf(page.getByRole('button', { name: /^연습 시간/ }));
    const hint = await boxOf(page.getByTestId('end-hint'));
    expect(hint.y).toBeGreaterThanOrEqual(error.y + error.height);
    expect(Math.abs(hint.x - field.x)).toBeLessThanOrEqual(1);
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
