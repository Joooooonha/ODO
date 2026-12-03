import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';

// 영상 상세의 코멘트 모양. 08_PracticeVideo_spec.md "영상 상세 (휴대폰)", "코멘트 시트", "영상 상세 (PC)", DESIGN.md 6번 "코멘트 스레드", 7번, 11번

const landscape = readFileSync(join(fileURLToPath(new URL('.', import.meta.url)), 'assets', 'landscape.webm'));

async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('요소를 찾지 못했다');
  return box;
}

const thread = (id: number, positionSeconds: number, content: string) => ({
  id,
  positionSeconds,
  createdAt: '2026-11-26T11:00:00Z',
  comments: [
    { id: id * 10, authorAccountId: 50, authorName: '김서연', content, createdAt: '2026-11-26T11:00:00Z', mine: false },
  ],
});

async function mockDetail(page: Page, threadCount = 14) {
  await page.route('**/api/teams/7', (route) =>
    route.fulfill({ json: { id: 7, name: '블랙홀', description: null, leaderName: '박준하', myRole: 'LEADER' } }),
  );
  await page.route('**/api/join-requests/me', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/teams/7/members', (route) =>
    route.fulfill({ json: [{ accountId: 50, name: '김서연', generation: 23, role: 'MEMBER' }] }),
  );
  await page.route('**/api/performances/3', (route) =>
    route.fulfill({ json: { id: 3, teamId: 7, name: '2026 정기공연', description: null, myRole: 'DIRECTOR' } }),
  );
  await page.route('**/api/performances/3/members', (route) =>
    route.fulfill({ json: [{ accountId: 50, name: '김서연', generation: 23, role: 'DIRECTOR' }] }),
  );
  await page.route('**/api/practice-videos/31', (route) =>
    route.fulfill({
      json: {
        id: 31,
        performanceId: 3,
        songId: 13,
        songName: 'Supernova',
        title: 'Supernova 후렴 정면',
        description: null,
        uploaderAccountId: 50,
        uploaderName: '김서연',
        status: 'READY',
        uploadedAt: '2026-11-26T10:00:00Z',
        playCount: 14,
        mine: false,
        viewedByMe: false,
        playback: { url: 'http://localhost:4173/media/landscape.webm', expiresAt: '2099-01-01T00:00:00Z' },
      },
    }),
  );
  await page.route('**/media/*.webm', (route) =>
    route.fulfill({ status: 200, contentType: 'video/webm', body: landscape }),
  );
  await page.route('**/api/practice-videos/31/views/me', (route) => route.fulfill({ status: 204 }));
  await page.route('**/api/practice-videos/31/plays', (route) => route.fulfill({ status: 204 }));
  await page.route('**/api/practice-videos/31/threads', (route) =>
    route.fulfill({
      json: Array.from({ length: threadCount }, (_, i) =>
        thread(500 + i, 1 + i, `${i + 1}번째 코멘트입니다. 동작이 헷갈려요`),
      ),
    }),
  );
}

test.describe('휴대폰(375px)', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test('아래 고정 버튼 "m:ss에 코멘트"는 화면 아래에 있고, 글자의 숫자는 고정폭이며, 마지막 스레드를 가리지 않는다', async ({
    page,
  }) => {
    await mockDetail(page);
    await page.goto('/teams/7/videos/31');
    const button = page.getByRole('button', { name: /^\d+:\d\d에 코멘트$/ });
    await expect(button).toBeVisible();
    const box = await boxOf(button);
    expect(Math.round(box.y + box.height)).toBeLessThanOrEqual(812);
    expect(box.y).toBeGreaterThan(600);
    await expect(page.getByTestId('comment-time')).toHaveCSS('font-variant-numeric', /tabular-nums/);

    const last = page.getByTestId('thread').last();
    await last.scrollIntoViewIfNeeded();
    const lastBox = await boxOf(last);
    expect(lastBox.y + lastBox.height).toBeLessThanOrEqual(box.y + 1);
  });

  test('스레드 행: 시점 열은 폭 40px로 줄마다 같은 자리이고, 행 높이는 56px 이상이다', async ({ page }) => {
    await mockDetail(page);
    await page.goto('/teams/7/videos/31');
    await expect(page.getByTestId('thread').first()).toBeVisible();
    const times = page.getByTestId('thread-time');
    const first = await boxOf(times.nth(0));
    const second = await boxOf(times.nth(1));
    expect(Math.round(first.width)).toBe(40);
    expect(Math.round(second.width)).toBe(40);
    expect(Math.round(second.x)).toBe(Math.round(first.x));
    expect((await boxOf(page.getByTestId('thread').first())).height).toBeGreaterThanOrEqual(56);
  });

  test('점 줄은 높이 44px 누르는 영역이고 진행 막대의 44px 영역과 세로로 겹치지 않으며, 점은 10px 원이다', async ({
    page,
  }) => {
    await mockDetail(page);
    await page.goto('/teams/7/videos/31');
    await page.waitForFunction(() => (document.querySelector('video')?.readyState ?? 0) >= 1);
    const row = page.getByTestId('marker-row');
    await expect(row).toBeVisible();
    const rowBox = await boxOf(row);
    expect(Math.round(rowBox.height)).toBe(44);
    const sliderBox = await boxOf(page.getByRole('slider', { name: '재생 위치' }));
    expect(rowBox.y + rowBox.height).toBeLessThanOrEqual(sliderBox.y + 0.5);
    const dot = await boxOf(page.getByTestId('marker').first());
    expect(Math.round(dot.width)).toBe(10);
    expect(Math.round(dot.height)).toBe(10);
  });

  test('영상, 점 줄, 진행 막대는 코멘트를 스크롤해도 위에 남는다', async ({ page }) => {
    await mockDetail(page);
    await page.goto('/teams/7/videos/31');
    await expect(page.getByTestId('thread').first()).toBeVisible();
    await page.getByTestId('thread').last().scrollIntoViewIfNeeded();
    await page.mouse.wheel(0, 600);
    expect((await boxOf(page.getByTestId('video-player'))).y).toBeCloseTo(0, 0);
    const slider = await boxOf(page.getByRole('slider', { name: '재생 위치' }));
    expect(slider.y).toBeLessThan(400);
    const row = await boxOf(page.getByTestId('marker-row'));
    expect(row.y).toBeGreaterThanOrEqual(0);
  });

  test('"m:ss에 코멘트"를 누르면 시트가 화면 아래에서 열리고 입력칸이 보인다', async ({ page }) => {
    await mockDetail(page);
    await page.goto('/teams/7/videos/31');
    await page.getByRole('button', { name: /^\d+:\d\d에 코멘트$/ }).click();
    const dialog = page.getByRole('dialog', { name: '코멘트' });
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveCSS('transform', 'none'); // 올라오는 움직임이 끝날 때까지 기다린다
    const box = await boxOf(dialog);
    expect(Math.round(box.y + box.height)).toBe(812);
    await expect(dialog.getByRole('textbox', { name: '코멘트' })).toBeVisible();
    await expect(dialog.getByRole('button', { name: '코멘트 달기' })).toBeVisible();
  });
});

test.describe('PC(1280px)', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('코멘트 열은 혼자 스크롤되고, 입력 영역은 열 맨 아래에 고정되어 스크롤해도 보인다', async ({ page }) => {
    await mockDetail(page, 30);
    await page.goto('/teams/7/videos/31');
    const comments = page.getByTestId('video-comments');
    await expect(page.getByTestId('thread').first()).toBeVisible();
    const list = page.getByTestId('thread-list');
    const overflow = await list.evaluate((node) => ({ scroll: node.scrollHeight, client: node.clientHeight }));
    expect(overflow.scroll).toBeGreaterThan(overflow.client);
    await list.evaluate((node) => (node.scrollTop = node.scrollHeight));
    // 페이지 자체는 스크롤되지 않는다
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    const composer = page.getByTestId('comment-composer');
    await expect(composer).toBeVisible();
    const columnBox = await boxOf(comments);
    const composerBox = await boxOf(composer);
    expect(Math.abs(composerBox.y + composerBox.height - (columnBox.y + columnBox.height))).toBeLessThanOrEqual(1);
    expect(composerBox.y + composerBox.height).toBeLessThanOrEqual(800);
  });

  test('입력칸에 포커스가 가면 영상이 일시 정지하고 시점 칩이 그 시점을 보여 준다', async ({ page }) => {
    await mockDetail(page);
    await page.goto('/teams/7/videos/31');
    await page.getByRole('button', { name: '재생' }).click();
    await page.waitForTimeout(1_200);
    await page.getByRole('textbox', { name: '코멘트' }).focus();
    await expect.poll(() => page.evaluate(() => document.querySelector('video')!.paused)).toBe(true);
    await expect(page.getByTestId('time-chip')).toHaveText(/^0:0[1-9]$/);
  });
});
