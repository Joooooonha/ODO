import { expect, test, type Page } from './fixtures';

// 공통 부품이 실제 브라우저에서 화면 너비에 맞는 모양으로 뜨는지 확인한다. 부품 확인 화면(/dev/components)을 쓴다.
// DESIGN.md 6번 "시트와 대화상자", "더 보기 메뉴", "토스트", "버튼", 11번 "터치 영역"

const MOBILE = { width: 375, height: 812 };
const DESKTOP = { width: 1280, height: 800 };

async function boxOf(locator: ReturnType<Page['locator']>) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('요소를 찾지 못했다');
  return box;
}

test.describe('휴대폰(375px)', () => {
  test.use({ viewport: MOBILE });

  test('시트는 화면 아래에 붙어 좌우를 채우고, 위쪽 모서리만 둥글다', async ({ page }) => {
    await page.goto('/dev/components');
    await page.getByRole('button', { name: '시트 열기' }).click();
    const sheet = page.getByRole('dialog', { name: '연습실 고르기' });
    await expect(sheet).toBeVisible();
    await expect(sheet).toHaveCSS('transform', 'none'); // 올라오는 움직임이 끝날 때까지 기다린다
    const box = await boxOf(sheet);
    expect(Math.round(box.x)).toBe(0);
    expect(Math.round(box.width)).toBe(MOBILE.width);
    expect(Math.round(box.y + box.height)).toBe(MOBILE.height);
    await expect(sheet).toHaveCSS('border-top-left-radius', '20px');
    await expect(sheet).toHaveCSS('border-bottom-left-radius', '0px');
  });

  test('확인 대화상자는 시트가 아니라 화면 가운데에, 좌우 여백을 빼고 뜬다', async ({ page }) => {
    await page.goto('/dev/components');
    await page.getByRole('button', { name: '확인 대화상자 열기' }).click();
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveCSS('transform', 'none');
    const box = await boxOf(dialog);
    expect(Math.round(box.x)).toBe(16);
    expect(Math.round(box.width)).toBe(MOBILE.width - 32);
    expect(Math.abs(box.y + box.height / 2 - MOBILE.height / 2)).toBeLessThanOrEqual(1);
  });

  test('더 보기 메뉴는 시트로 뜬다', async ({ page }) => {
    await page.goto('/dev/components');
    await page.getByRole('button', { name: '더 보기' }).click();
    const sheet = page.getByRole('dialog', { name: '더 보기' });
    await expect(sheet).toBeVisible();
    await expect(sheet).toHaveCSS('transform', 'none');
    const box = await boxOf(sheet);
    expect(Math.round(box.y + box.height)).toBe(MOBILE.height);
    await expect(page.getByRole('menu')).toHaveCount(0);
  });

  test('토스트는 화면 아래에서 12px 위에, 좌우 여백 안에 뜬다(아래 고정된 것이 없는 화면)', async ({ page }) => {
    await page.goto('/dev/components');
    await page.getByRole('button', { name: '토스트 띄우기' }).click();
    const toast = page.getByTestId('toast');
    await expect(toast).toBeVisible();
    await expect(toast).toHaveCSS('transform', 'none');
    const box = await boxOf(toast);
    expect(Math.round(MOBILE.height - (box.y + box.height))).toBe(12);
    expect(Math.round(box.x)).toBe(16);
    expect(Math.round(box.width)).toBe(MOBILE.width - 32);
  });

  test('더 보기에서 "삭제"를 누르면 확인 대화상자의 "취소"에 포커스가 가고, 닫으면 "더 보기"로 돌아간다(PR 25 리뷰)', async ({
    page,
  }) => {
    await page.goto('/dev/components');
    const more = page.getByRole('button', { name: '더 보기' });
    await more.click();
    await page.getByRole('dialog', { name: '더 보기' }).getByRole('button', { name: '삭제' }).click();
    const dialog = page.getByRole('alertdialog');
    const cancel = dialog.getByRole('button', { name: '취소' });
    await expect(cancel).toBeFocused();
    await page.waitForTimeout(500); // 시트가 닫히는 움직임이 끝난 뒤에도 그대로인지
    await expect(cancel).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(more).toBeFocused();
  });

  test('아이콘 버튼과 글자 버튼의 터치 영역은 44px 이상이다', async ({ page }) => {
    await page.goto('/dev/components');
    const icon = await boxOf(page.getByRole('button', { name: '더 보기' }));
    expect(icon.width).toBeGreaterThanOrEqual(44);
    expect(icon.height).toBeGreaterThanOrEqual(44);
    const text = await boxOf(page.getByRole('button', { name: '건너뛰기' }));
    expect(text.height).toBeGreaterThanOrEqual(44);
  });
});

test.describe('PC(1280px)', () => {
  test.use({ viewport: DESKTOP });

  test('시트는 화면 가운데 대화상자(최대 너비 480px, 네 모서리 12px)로 뜬다', async ({ page }) => {
    await page.goto('/dev/components');
    await page.getByRole('button', { name: '시트 열기' }).click();
    const dialog = page.getByRole('dialog', { name: '연습실 고르기' });
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveCSS('transform', 'none');
    const box = await boxOf(dialog);
    expect(Math.round(box.width)).toBe(480);
    expect(Math.abs(box.x + box.width / 2 - DESKTOP.width / 2)).toBeLessThanOrEqual(1);
    expect(Math.abs(box.y + box.height / 2 - DESKTOP.height / 2)).toBeLessThanOrEqual(1);
    await expect(dialog).toHaveCSS('border-bottom-left-radius', '12px');
    await expect(dialog.getByTestId('sheet-handle')).toBeHidden();
  });

  test('더 보기 메뉴는 버튼 바로 아래 팝오버(최소 너비 200px)로 뜬다', async ({ page }) => {
    await page.goto('/dev/components');
    const trigger = page.getByRole('button', { name: '더 보기' });
    await trigger.click();
    const menu = page.getByRole('menu');
    await expect(menu).toBeVisible();
    await expect(page.getByRole('dialog', { name: '더 보기' })).toHaveCount(0);
    const triggerBox = await boxOf(trigger);
    const menuBox = await boxOf(menu);
    expect(menuBox.y).toBeGreaterThanOrEqual(triggerBox.y + triggerBox.height);
    expect(menuBox.y - (triggerBox.y + triggerBox.height)).toBeLessThanOrEqual(8);
    expect(menuBox.width).toBeGreaterThanOrEqual(200);
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
  });

  test('키보드로 더 보기에서 "삭제"를 고르면 "취소"에 포커스가 가고, "취소"로 닫으면 "더 보기"로 돌아간다(PR 25 리뷰)', async ({
    page,
  }) => {
    await page.goto('/dev/components');
    const more = page.getByRole('button', { name: '더 보기' });
    await more.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('menu')).toBeVisible();
    await page.getByRole('menuitem', { name: '삭제' }).focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('alertdialog');
    const cancel = dialog.getByRole('button', { name: '취소' });
    await expect(cancel).toBeFocused();
    await page.waitForTimeout(500);
    await expect(cancel).toBeFocused();
    await page.keyboard.press('Enter'); // "취소"
    await expect(dialog).toHaveCount(0);
    await expect(more).toBeFocused();
  });

  test('키보드로 옮긴 포커스에는 2px 테두리를 2px 띄워 보인다', async ({ page }) => {
    await page.goto('/dev/components');
    await page.getByRole('button', { name: '시트 열기' }).focus();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Shift+Tab');
    const focused = page.getByRole('button', { name: '시트 열기' });
    await expect(focused).toBeFocused();
    await expect(focused).toHaveCSS('outline-width', '2px');
    await expect(focused).toHaveCSS('outline-offset', '2px');
  });
});
