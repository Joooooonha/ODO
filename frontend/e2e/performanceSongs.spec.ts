import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';

// 곡 탭, 명단 탭, 명단에 추가의 모양. 06_Performance_spec.md 화면 섹션, DESIGN.md 6번(묶음, 머리글, 시트와 대화상자, 더 보기 메뉴), 7번

const MOBILE = { width: 375, height: 812 };
const DESKTOP = { width: 1280, height: 800 };

async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('요소를 찾지 못했다');
  return box;
}

async function mockPerformance(page: Page, performanceRole: 'DIRECTOR' | 'MEMBER' = 'DIRECTOR') {
  await page.route('**/api/teams', (route) => route.fulfill({ json: [{ id: 7, name: '블랙홀', myRole: 'LEADER' }] }));
  await page.route('**/api/teams/7', (route) =>
    route.fulfill({ json: { id: 7, name: '블랙홀', description: null, leaderName: '박준하', myRole: 'LEADER' } }),
  );
  await page.route('**/api/join-requests/me', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/teams/7/members', (route) =>
    route.fulfill({
      json: [
        { accountId: 42, name: '박준하', generation: 24, role: 'LEADER' },
        { accountId: 50, name: '김서연', generation: 23, role: 'MEMBER' },
        { accountId: 51, name: '이도윤', generation: null, role: 'MEMBER' },
      ],
    }),
  );
  await page.route('**/api/performances/3', (route) =>
    route.fulfill({ json: { id: 3, teamId: 7, name: '2026 정기공연', description: null, myRole: performanceRole } }),
  );
  await page.route('**/api/performances/3/songs', (route) =>
    route.fulfill({
      json: [
        {
          id: 12,
          performanceId: 3,
          name: 'Hype Boy (Remix)',
          directorAccountId: 42,
          directorName: '박준하',
          mine: true,
        },
        { id: 13, performanceId: 3, name: 'Supernova', directorAccountId: 50, directorName: '김서연', mine: false },
      ],
    }),
  );
  await page.route('**/api/performances/3/members', (route) =>
    route.fulfill({
      json: [
        { accountId: 42, name: '박준하', generation: 24, role: 'DIRECTOR' },
        { accountId: 50, name: '김서연', generation: 23, role: 'DIRECTOR' },
        { accountId: 60, name: '정하늘', generation: 25, role: 'MEMBER' },
      ],
    }),
  );
}

test.describe('휴대폰(375px)', () => {
  test.use({ viewport: MOBILE });

  test('곡 탭: 곡마다 흰 묶음 하나, 묶음 사이 12px, 곡 더 보기의 누르는 영역은 44px 이상이다', async ({ page }) => {
    await mockPerformance(page);
    await page.goto('/teams/7/performances/3/songs');
    const first = page.getByRole('region', { name: 'Hype Boy (Remix)' });
    const second = page.getByRole('region', { name: 'Supernova' });
    await expect(first).toBeVisible();
    const a = await boxOf(first);
    const b = await boxOf(second);
    expect(Math.round(b.y - (a.y + a.height))).toBe(12);
    await expect(first).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    const more = await boxOf(first.getByRole('button', { name: '곡 더 보기' }));
    expect(more.width).toBeGreaterThanOrEqual(44);
    expect(more.height).toBeGreaterThanOrEqual(44);
    expect(Math.round(more.x + more.width)).toBeLessThanOrEqual(Math.round(a.x + a.width));
  });

  test('곡 탭: 디렉터의 "곡 만들기"는 하단 내비게이션 없이 화면 아래에 좌우 여백 안을 채우고, 누르면 시트가 뜬다', async ({
    page,
  }) => {
    await mockPerformance(page);
    await page.goto('/teams/7/performances/3/songs');
    const button = page.getByRole('button', { name: '곡 만들기' });
    await expect(button).toBeVisible();
    const box = await boxOf(button);
    expect(Math.round(box.width)).toBe(MOBILE.width - 32);
    expect(MOBILE.height - (box.y + box.height)).toBeLessThanOrEqual(16);
    await button.click();
    const sheet = page.getByRole('dialog', { name: '곡 만들기' });
    await expect(sheet).toBeVisible();
    await expect(sheet).toHaveCSS('transform', 'none');
    const sheetBox = await boxOf(sheet);
    expect(Math.round(sheetBox.y + sheetBox.height)).toBe(MOBILE.height);
  });

  test('곡 삭제 확인 대화상자는 화면 가운데에 좌우 여백을 빼고 뜬다', async ({ page }) => {
    await mockPerformance(page);
    await page.goto('/teams/7/performances/3/songs');
    await page.getByRole('region', { name: 'Hype Boy (Remix)' }).getByRole('button', { name: '곡 더 보기' }).click();
    await page.getByRole('dialog', { name: '곡 더 보기' }).getByRole('button', { name: '삭제' }).click();
    const dialog = page.getByRole('alertdialog', { name: '이 곡을 삭제할까요?' });
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveCSS('transform', 'none');
    const box = await boxOf(dialog);
    expect(Math.round(box.x)).toBe(16);
    expect(Math.round(box.width)).toBe(MOBILE.width - 32);
    expect(Math.abs(box.y + box.height / 2 - MOBILE.height / 2)).toBeLessThanOrEqual(1);
  });

  test('명단 탭: 묶음 머리글(디렉터, 팀원)이 흰 묶음 위에 있고 "디렉터로 지정" 버튼은 44px 이상이다', async ({
    page,
  }) => {
    await mockPerformance(page);
    await page.goto('/teams/7/performances/3/members');
    const directors = page.getByRole('region', { name: /^디렉터 2/ });
    const members = page.getByRole('region', { name: /^팀원 1/ });
    await expect(directors).toBeVisible();
    await expect(directors).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    const d = await boxOf(directors);
    const m = await boxOf(members);
    expect(m.y).toBeGreaterThan(d.y + d.height);
    const designate = await boxOf(members.getByRole('button', { name: '정하늘 디렉터로 지정' }));
    expect(designate.height).toBeGreaterThanOrEqual(44);
  });

  test('명단에 추가: "N명 추가"는 아래 고정이고, 마지막 팀원이 버튼에 가리지 않는다', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 560 });
    await mockPerformance(page);
    await page.goto('/teams/7/performances/3/members/add');
    const button = page.getByRole('button', { name: '0명 추가' });
    await expect(button).toBeVisible();
    const box = await boxOf(button);
    expect(Math.round(box.width)).toBe(375 - 32);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const bar = await boxOf(page.getByTestId('bottom-action'));
    const last = await boxOf(page.getByText('이도윤'));
    expect(last.y + last.height).toBeLessThanOrEqual(bar.y);
  });
});

test.describe('PC(1280px)', () => {
  test.use({ viewport: DESKTOP });

  test('곡 탭: "곡 만들기"는 내용 열 맨 위 오른쪽 끝에 두고, 곡 더 보기는 팝오버로 열린다', async ({ page }) => {
    await mockPerformance(page);
    await page.goto('/teams/7/performances/3/songs');
    const create = await boxOf(page.getByRole('button', { name: '곡 만들기' }));
    const column = await boxOf(page.getByTestId('content-column'));
    const first = await boxOf(page.getByRole('region', { name: 'Hype Boy (Remix)' }));
    expect(create.y).toBeLessThan(first.y);
    expect(Math.round(create.x + create.width)).toBe(Math.round(column.x + column.width));
    await page.getByRole('region', { name: 'Hype Boy (Remix)' }).getByRole('button', { name: '곡 더 보기' }).click();
    await expect(page.getByRole('menu')).toBeVisible();
    await expect(page.getByRole('menuitem', { name: '이름 수정' })).toBeVisible();
  });

  test('명단에 추가: 흰 바탕 입력 화면이라 "N명 추가"는 고정하지 않고 내용 바로 아래에 둔다', async ({ page }) => {
    await mockPerformance(page);
    await page.goto('/teams/7/performances/3/members/add');
    await expect(page.getByTestId('bottom-action')).toHaveCSS('position', 'static');
  });
});

test.describe('곡 시트를 닫는 동안', () => {
  test.use({ viewport: MOBILE });

  test('"이름 수정" 시트는 닫히는 동안에도 제목이 "이름 수정"으로 남는다("곡 만들기"로 바뀌지 않는다)', async ({
    page,
  }) => {
    await mockPerformance(page);
    await page.goto('/teams/7/performances/3/songs');
    await page.getByRole('region', { name: 'Hype Boy (Remix)' }).getByRole('button', { name: '곡 더 보기' }).click();
    await page.getByRole('dialog', { name: '곡 더 보기' }).getByRole('button', { name: '이름 수정' }).click();
    const sheet = page.getByRole('dialog', { name: '이름 수정' });
    await expect(sheet).toBeVisible();
    // 닫히는 동안 시트 제목을 매 프레임 기록한다
    await page.evaluate(() => {
      const seen: string[] = [];
      (window as unknown as { __titles: string[] }).__titles = seen;
      const tick = () => {
        for (const d of document.querySelectorAll('[role="dialog"]')) {
          const label = d.getAttribute('aria-labelledby');
          const title = label ? document.getElementById(label)?.textContent : null;
          if (title) seen.push(title);
        }
        requestAnimationFrame(tick);
      };
      tick();
    });
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: /이름 수정|곡 만들기/ })).toHaveCount(0);
    const titles = await page.evaluate(() => (window as unknown as { __titles: string[] }).__titles);
    expect(titles).toContain('이름 수정');
    expect(titles).not.toContain('곡 만들기');
  });
});
