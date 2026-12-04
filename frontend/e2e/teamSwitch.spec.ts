import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';

// 팀 바꾸기의 모양. 02_TeamSpace_spec.md "팀 목록 카드", DESIGN.md 6번 "상단 바", "팀 바꾸기 자리", "팀 목록 카드"

const MOBILE = { width: 375, height: 812 };
const DESKTOP = { width: 1280, height: 800 };

async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('요소를 찾지 못했다');
  return box;
}

async function mockTeams(page: Page) {
  await page.route('**/api/teams', (route) =>
    route.fulfill({
      json: [
        { id: 7, name: '블랙홀', myRole: 'LEADER' },
        { id: 9, name: '브레이킹 크루', myRole: 'MEMBER' },
      ],
    }),
  );
  await page.route('**/api/join-requests/me', (route) => route.fulfill({ json: [] }));
}

/** 카드는 상자가 늘어난 것이다: 왼쪽 위가 상자와 같고, 정한 너비까지 넓어진다 */
async function expectGrownFrom(
  card: Locator,
  box: { x: number; y: number; width: number; height: number },
  width: number,
) {
  await expect.poll(async () => Math.round((await boxOf(card)).width)).toBe(width);
  const grown = await boxOf(card);
  expect(Math.abs(grown.x - box.x)).toBeLessThanOrEqual(2);
  expect(Math.abs(grown.y - box.y)).toBeLessThanOrEqual(2);
  expect(grown.width).toBeGreaterThan(box.width);
  expect(grown.height).toBeGreaterThan(box.height);
}

async function scrollDown(page: Page) {
  await page.evaluate(() => {
    document.body.style.minHeight = '3000px';
    window.scrollTo(0, 600);
  });
}

const heightOf = (locator: Locator) => async () => Math.round((await boxOf(locator)).height);

test.describe('휴대폰(375px)', () => {
  test.use({ viewport: MOBILE });

  test('상단 바는 맨 위에서 76px이고 스크롤하면 56px로 줄어 그 자리에 있으며, 화면 바탕과 같은 색이다', async ({
    page,
  }) => {
    await mockTeams(page);
    await page.goto('/teams/7/schedules');
    const bar = page.getByTestId('team-bar');
    await expect(bar).toBeVisible();
    const box = await boxOf(bar);
    expect(Math.round(box.height)).toBe(76);
    expect(Math.round(box.y)).toBe(0);
    expect(Math.round(box.width)).toBe(MOBILE.width);
    await expect(bar).toHaveCSS('background-color', 'rgb(245, 245, 245)'); // 회색 바탕 화면(일정)
    await scrollDown(page);
    await expect.poll(heightOf(bar)).toBe(56);
    expect(Math.round((await boxOf(bar)).y)).toBe(0);
    await expect(bar).toHaveCSS('border-bottom-color', 'rgb(229, 229, 229)');
  });

  test('PC 위쪽 바는 보이지 않고, 상단 바의 팀 이름은 한 줄에 말줄임으로 줄인다', async ({ page }) => {
    await page.route('**/api/teams', (route) =>
      route.fulfill({ json: [{ id: 7, name: '아주아주아주아주아주아주아주아주 긴 팀 이름입니다', myRole: 'LEADER' }] }),
    );
    await page.route('**/api/join-requests/me', (route) => route.fulfill({ json: [] }));
    await page.goto('/teams/7/schedules');
    await expect(page.getByTestId('top-bar')).toBeHidden();
    const name = page.getByTestId('team-bar').getByText('아주아주아주아주아주아주아주아주 긴 팀 이름입니다');
    await expect(name).toHaveCSS('text-overflow', 'ellipsis');
    await expect(name).toHaveCSS('white-space', 'nowrap');
    const bar = await boxOf(page.getByTestId('team-bar'));
    const button = await boxOf(page.getByTestId('team-bar').getByRole('button', { name: /, 팀 바꾸기$/ }));
    expect(button.x + button.width).toBeLessThanOrEqual(bar.x + bar.width);
    // 이름이 길어도 꺾쇠는 보인다
    await expect(
      page
        .getByTestId('team-bar')
        .getByRole('button', { name: /, 팀 바꾸기$/ })
        .locator('svg'),
    ).toBeInViewport();
  });

  test('상자를 누르면 같은 자리에서 카드로 늘어나고, 팀을 고르면 같은 탭의 새 팀 화면으로 간다', async ({ page }) => {
    await mockTeams(page);
    await page.goto('/teams/7/performances');
    const trigger = page.getByTestId('team-bar').getByRole('button', { name: '팀 스페이스 블랙홀, 팀 바꾸기' });
    await expect(trigger).toBeVisible();
    const triggerBox = await boxOf(trigger);
    expect(Math.round(triggerBox.height)).toBe(60);
    await trigger.click();
    const card = page.getByRole('dialog', { name: '팀 바꾸기' });
    await expectGrownFrom(card, triggerBox, MOBILE.width - 32);
    const box = await boxOf(card);
    expect(box.y + box.height).toBeLessThan(MOBILE.height);
    await card.getByRole('button', { name: /브레이킹 크루/ }).click();
    await expect(page).toHaveURL(/\/teams\/9\/performances$/);
    await expect(card).toHaveCount(0);
    await expect(
      page.getByTestId('team-bar').getByRole('button', { name: '팀 스페이스 브레이킹 크루, 팀 바꾸기' }),
    ).toBeVisible();
  });

  test('카드가 열리면 상단 바와 하단 내비게이션까지 옅게 어두워지고, 상단 바의 아랫선이 사라진다', async ({ page }) => {
    await mockTeams(page);
    await page.goto('/teams/7/schedules');
    const bar = page.getByTestId('team-bar');
    await expect(bar).toBeVisible();
    await scrollDown(page);
    await expect(bar).toHaveCSS('border-bottom-color', 'rgb(229, 229, 229)');
    await bar.getByRole('button', { name: '팀 스페이스 블랙홀, 팀 바꾸기' }).click();
    const backdrop = page.getByTestId('team-switch-backdrop');
    await expect(backdrop).toHaveCSS('background-color', 'rgba(0, 0, 0, 0.32)');
    await expect(backdrop).toHaveCSS('opacity', '1');
    expect(await boxOf(backdrop)).toEqual({ x: 0, y: 0, ...MOBILE });
    await expect(bar).toHaveCSS('border-bottom-color', 'rgba(0, 0, 0, 0)');
    // 상단 바의 오른쪽 끝과 하단 내비게이션 가운데를 짚으면 배경이 맨 위에 있다
    const nav = await boxOf(page.getByTestId('bottom-nav'));
    for (const [x, y] of [
      [MOBILE.width - 4, 4],
      [MOBILE.width / 2, nav.y + nav.height / 2],
    ] as const) {
      const hit = await page.evaluate(([px, py]) => document.elementFromPoint(px, py)?.getAttribute('data-testid'), [
        x,
        y,
      ] as const);
      expect(hit).toBe('team-switch-backdrop');
    }
  });

  test('스크롤하면 머리말 없는 한 줄 상자가 되고, 그 자리에서 카드로 늘어난다', async ({ page }) => {
    await mockTeams(page);
    await page.goto('/teams/7/schedules');
    const trigger = page.getByTestId('team-bar').getByRole('button', { name: '팀 스페이스 블랙홀, 팀 바꾸기' });
    await expect(trigger.getByText('팀 스페이스')).toBeVisible();
    await scrollDown(page);
    await expect.poll(heightOf(trigger)).toBe(44);
    await expect(trigger.getByText('팀 스페이스')).toBeHidden();
    const triggerBox = await boxOf(trigger);
    await trigger.click();
    await expectGrownFrom(page.getByRole('dialog', { name: '팀 바꾸기' }), triggerBox, MOBILE.width - 32);
  });

  test('회색 바탕 화면의 닫힌 상자는 흰색이다', async ({ page }) => {
    await mockTeams(page);
    await page.goto('/teams/7/schedules');
    const trigger = page.getByTestId('team-bar').getByRole('button', { name: '팀 스페이스 블랙홀, 팀 바꾸기' });
    await expect(trigger).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  });

  test('홈에는 상단 바가 없다', async ({ page }) => {
    await mockTeams(page);
    // 아무것도 안 그려서 통과하는 것이 아님을 확인한다: 최상위 화면에는 상단 바가 있다
    await page.goto('/teams/7/schedules');
    await expect(page.getByTestId('team-bar')).toBeVisible();
    await page.goto('/');
    await expect(page.getByTestId('bottom-nav')).toBeVisible();
    await expect(page.getByTestId('team-bar')).toHaveCount(0);
  });
});

test.describe('좁은 창(800×600)의 휠과 키보드', () => {
  test.use({ viewport: { width: 800, height: 600 } });

  test('카드가 열린 동안에는 휠과 방향키로 뒤 화면이 스크롤되지 않고, 닫으면 다시 스크롤된다', async ({ page }) => {
    await mockTeams(page);
    await page.goto('/teams/7/schedules');
    const trigger = page.getByTestId('team-bar').getByRole('button', { name: '팀 스페이스 블랙홀, 팀 바꾸기' });
    await expect(trigger).toBeVisible();
    await page.evaluate(() => (document.body.style.minHeight = '3000px'));
    const scrollY = () => page.evaluate(() => window.scrollY);
    await trigger.click();
    const card = page.getByRole('dialog', { name: '팀 바꾸기' });
    await expectGrownFrom(card, await boxOf(trigger), 360);
    const box = await boxOf(card);
    // 어두운 배경과 카드 머리글 위에서 휠을 굴린다
    for (const [x, y] of [
      [700, 500],
      [box.x + 100, box.y + 20],
    ] as const) {
      await page.mouse.move(x, y);
      await page.mouse.wheel(0, 300);
    }
    await page.keyboard.press('ArrowDown');
    // 스크롤은 한 박자 늦게 일어나므로 기다린 뒤 잰다
    await page.waitForTimeout(500);
    expect(await scrollY()).toBe(0);
    await expect(card.getByText('팀 스페이스')).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(card).toHaveCount(0);
    await page.mouse.move(700, 500);
    await page.mouse.wheel(0, 300);
    await expect.poll(scrollY).toBeGreaterThan(0);
  });
});

test.describe('PC(1280px)', () => {
  test.use({ viewport: DESKTOP });

  test('휴대폰 상단 바는 보이지 않는다', async ({ page }) => {
    await mockTeams(page);
    await page.goto('/teams/7/schedules');
    // 휴대폰 상단 바는 DOM에 있되 화면 너비로 숨긴다(없어서 통과하는 것이 아님을 개수로 확인한다)
    await expect(page.getByTestId('team-bar')).toHaveCount(1);
    await expect(page.getByTestId('team-bar')).toBeHidden();
    await expect(page.getByTestId('team-bar')).toHaveCSS('display', 'none');
    await expect(page.getByTestId('top-bar')).toBeVisible();
  });

  test('위쪽 바의 상자가 같은 자리에서 272px 카드로 늘어나고, 팀을 고르면 닫힌다', async ({ page }) => {
    await mockTeams(page);
    await page.goto('/teams/7/schedules');
    const trigger = page.getByTestId('top-bar').getByRole('button', { name: '팀 스페이스 블랙홀, 팀 바꾸기' });
    await expect(trigger).toBeVisible();
    const triggerBox = await boxOf(trigger);
    expect(Math.round(triggerBox.height)).toBe(48);
    await trigger.click();
    const card = page.getByTestId('team-switch-popover');
    await expectGrownFrom(card, triggerBox, 272);
    await card.getByRole('button', { name: /브레이킹 크루/ }).click();
    await expect(page).toHaveURL(/\/teams\/9\/schedules$/);
    await expect(card).toHaveCount(0);
  });

  test('흰 위쪽 바의 닫힌 상자는 옅은 회색이다', async ({ page }) => {
    await mockTeams(page);
    await page.goto('/teams/7/schedules');
    const trigger = page.getByTestId('top-bar').getByRole('button', { name: '팀 스페이스 블랙홀, 팀 바꾸기' });
    await expect(trigger).toHaveCSS('background-color', 'rgb(245, 245, 245)');
  });
});
