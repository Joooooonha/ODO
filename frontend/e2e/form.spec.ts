import type { Locator } from '@playwright/test';
import { expect, test } from './fixtures';

// 입력 부품과 아래 고정 주요 버튼이 실제 브라우저에서 규칙대로 놓이는지 확인한다. 부품 확인 화면(/dev/components)을 쓴다.
// DESIGN.md 6번 "입력칸", "여러 줄 입력칸", "버튼", "토스트", 7번 "휴대폰과 PC 대응", 9번 "화면을 떠날 때"

const MOBILE = { width: 375, height: 812 };
const DESKTOP = { width: 1280, height: 800 };

async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('요소를 찾지 못했다');
  return box;
}

test.describe('휴대폰(375px)', () => {
  test.use({ viewport: MOBILE });

  test('여러 줄 입력칸은 처음 3줄 높이이고, 글이 늘면 8줄 높이까지 커진 뒤 칸 안에서 스크롤한다', async ({ page }) => {
    await page.goto('/dev/components');
    const memo = page.getByRole('textbox', { name: '메모' });
    // 글자 16px, 행간 1.5 → 한 줄 24px. 위아래 안쪽 여백 12px씩, 테두리 1px씩
    const lines = (n: number) => n * 24 + 12 * 2 + 1 * 2;
    expect(Math.round((await boxOf(memo)).height)).toBe(lines(3));

    await memo.fill(['1', '2', '3', '4', '5'].join('\n'));
    expect(Math.round((await boxOf(memo)).height)).toBe(lines(5));

    await memo.fill(Array.from({ length: 20 }, (_, i) => String(i + 1)).join('\n'));
    expect(Math.round((await boxOf(memo)).height)).toBe(lines(8));
    const scrolls = await memo.evaluate((el) => el.scrollHeight > el.clientHeight);
    expect(scrolls).toBe(true);
  });

  test('화면 너비가 바뀌어 줄바꿈이 달라지면 여러 줄 입력칸 높이도 맞춘다(PR 26 리뷰)', async ({ page }) => {
    await page.goto('/dev/components');
    const memo = page.getByRole('textbox', { name: '메모' });
    await memo.fill('가'.repeat(100));
    const height = async () => Math.round((await boxOf(memo)).height);
    const scrolls = () => memo.evaluate((el) => el.scrollHeight > el.clientHeight);
    const narrow = await height();
    expect(await scrolls()).toBe(false);

    await page.setViewportSize({ width: 740, height: 812 });
    await expect.poll(height).toBeLessThan(narrow);
    expect(await scrolls()).toBe(false);

    await page.setViewportSize(MOBILE);
    await expect.poll(height).toBe(narrow);
    expect(await scrolls()).toBe(false);
  });

  test('입력칸에 포커스가 가면 테두리가 2px 진한 색이 되고, 오류면 2px 오류 색이다', async ({ page }) => {
    await page.goto('/dev/components');
    const title = page.getByRole('textbox', { name: '제목' });
    await expect(title).toHaveCSS('border-top-width', '1px');
    await title.focus();
    await expect(title).toHaveCSS('border-top-width', '2px');
    await expect(title).toHaveCSS('border-top-color', 'rgb(17, 17, 17)');

    await title.fill('');
    await page.getByRole('button', { name: '입력 확인' }).click();
    await expect(title).toHaveAttribute('aria-invalid', 'true');
    await expect(title).toHaveCSS('border-top-width', '2px');
    await expect(title).toHaveCSS('border-top-color', 'rgb(217, 56, 30)');
  });

  test('하위 화면의 아래 고정 버튼은 화면 아래 흰 영역에 좌우 여백 안을 채워 붙는다', async ({ page }) => {
    await page.goto('/dev/components?action=white');
    const bar = page.getByTestId('bottom-action');
    const button = bar.getByRole('button', { name: '저장하기' });
    const barBox = await boxOf(bar);
    expect(Math.round(barBox.y + barBox.height)).toBe(MOBILE.height);
    await expect(bar).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    const buttonBox = await boxOf(button);
    expect(Math.round(buttonBox.x)).toBe(16);
    expect(Math.round(buttonBox.width)).toBe(MOBILE.width - 32);
    expect(Math.round(buttonBox.height)).toBe(48);
  });

  test('최상위 화면의 아래 고정 버튼은 하단 내비게이션 바로 위 12px에 붙는다', async ({ page }) => {
    await page.goto('/dev/components?action=nav');
    const button = page.getByTestId('bottom-action').getByRole('button', { name: '저장하기' });
    const box = await boxOf(button);
    expect(Math.round(MOBILE.height - (box.y + box.height))).toBe(56 + 12);
  });

  test('아래 고정 버튼이 있으면 토스트는 그 위 12px에 뜬다', async ({ page }) => {
    await page.goto('/dev/components?action=white');
    await page.getByRole('button', { name: '토스트 띄우기' }).click();
    const toast = page.getByTestId('toast');
    await expect(toast).toBeVisible();
    await expect(toast).toHaveCSS('transform', 'none');
    const barBox = await boxOf(page.getByTestId('bottom-action'));
    const toastBox = await boxOf(toast);
    expect(Math.round(barBox.y - (toastBox.y + toastBox.height))).toBe(12);
  });

  test('아래 고정 버튼이 있어도 마지막 내용이 버튼에 가리지 않는다', async ({ page }) => {
    await page.goto('/dev/components?action=white');
    const last = page.getByTestId('gallery-end');
    await expect(last).toBeVisible(); // 화면이 다 그려진 뒤에 맨 아래로 스크롤한다
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const barBox = await boxOf(page.getByTestId('bottom-action'));
    const lastBox = await boxOf(last);
    expect(lastBox.y + lastBox.height).toBeLessThanOrEqual(barBox.y);
  });

  test('하단 내비게이션이 있는 화면에서 시트를 열면 시트가 내비게이션 위에 뜬다', async ({ page }) => {
    await page.goto('/dev/components?action=nav');
    await expect(page.getByTestId('bottom-nav')).toBeVisible();
    await page.getByRole('button', { name: '시트 열기' }).click();
    const sheet = page.getByRole('dialog', { name: '연습실 고르기' });
    await expect(sheet).toHaveCSS('transform', 'none');
    const nav = await boxOf(page.locator('[data-testid="bottom-nav"]'));
    // 내비게이션 자리의 맨 위에 보이는 것이 시트여야 한다
    const topIsSheet = await page.evaluate(
      ([x, y]) => document.elementFromPoint(x!, y!)?.closest('[role="dialog"]') !== null,
      [nav.x + nav.width / 2, nav.y + nav.height / 2],
    );
    expect(topIsSheet).toBe(true);
  });

  test('입력한 내용이 있는데 브라우저의 뒤로 가기를 하면 "쓰던 내용을 버릴까요?"를 묻는다', async ({ page }) => {
    await page.goto('/dev/components');
    await page.getByRole('navigation', { name: '공연 메뉴' }).getByRole('link', { name: '곡' }).click();
    await expect(page).toHaveURL(/\/dev\/components\/songs$/);
    // 대화상자가 떠 있으면 뒤 화면은 접근성 트리에서 빠지므로, 입력값은 칸을 직접 찾아 확인한다
    const title = page.locator('input[name="title"]');
    await title.fill('후렴 연습');
    await page.goBack();
    const dialog = page.getByRole('alertdialog', { name: '쓰던 내용을 버릴까요?' });
    await expect(dialog).toBeVisible();
    // 대화상자가 떠 있는 동안 주소창은 앞 주소일 수 있다(라우터의 뒤로 가기 막기). 화면과 입력한 글은 그대로다
    await expect(title).toHaveValue('후렴 연습');
    await dialog.getByRole('button', { name: '취소' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page).toHaveURL(/\/dev\/components\/songs$/);
    await expect(title).toHaveValue('후렴 연습');

    await page.goBack();
    await dialog.getByRole('button', { name: '버리기' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page).toHaveURL(/\/dev\/components$/);
  });
});

test.describe('PC(1280px)', () => {
  test.use({ viewport: DESKTOP });

  test('흰 바탕 화면의 주요 버튼은 고정하지 않고, 내용 바로 아래 24px에 내용 열 너비로 둔다', async ({ page }) => {
    await page.goto('/dev/components?action=white');
    const demo = page.getByTestId('action-demo');
    const button = page.getByTestId('bottom-action').getByRole('button', { name: '저장하기' });
    await expect(page.getByTestId('bottom-action')).toHaveCSS('position', 'static');
    const before = await boxOf(demo.getByTestId('action-demo-content'));
    const box = await boxOf(button);
    expect(Math.round(box.y - (before.y + before.height))).toBe(24);
    expect(Math.round(box.width)).toBe(Math.round((await boxOf(demo)).width));
  });

  test('회색 바탕 화면의 주요 버튼은 내용 열 맨 위 줄의 오른쪽 끝에, 글자에 맞는 너비로 둔다', async ({ page }) => {
    await page.goto('/dev/components?action=gray');
    const demo = page.getByTestId('action-demo');
    const button = page.getByTestId('bottom-action').getByRole('button', { name: '저장하기' });
    await expect(page.getByTestId('bottom-action')).toHaveCSS('position', 'static');
    const demoBox = await boxOf(demo);
    const box = await boxOf(button);
    expect(Math.round(box.x + box.width)).toBe(Math.round(demoBox.x + demoBox.width));
    expect(box.width).toBeLessThan(200);
    const content = await boxOf(demo.getByTestId('action-demo-content'));
    expect(box.y).toBeLessThan(content.y);
  });
});
