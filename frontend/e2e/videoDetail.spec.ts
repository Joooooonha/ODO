import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';

// 영상 상세의 모양. 08_PracticeVideo_spec.md "영상 상세 (휴대폰)", "영상 상세 (PC)", DESIGN.md 6번 "영상 플레이어"
// 재생 주소는 e2e/assets의 작은 webm으로 대신한다(가로 16:9, 세로 9:16)

const assets = join(fileURLToPath(new URL('.', import.meta.url)), 'assets');
const landscape = readFileSync(join(assets, 'landscape.webm'));
const portrait = readFileSync(join(assets, 'portrait.webm'));

async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('요소를 찾지 못했다');
  return box;
}

async function mockDetail(page: Page, kind: 'landscape' | 'portrait' = 'landscape', mine = false) {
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
        description: '0:40부터 대형 이동',
        uploaderAccountId: mine ? 42 : 50,
        uploaderName: mine ? '박준하' : '김서연',
        status: 'READY',
        uploadedAt: '2026-11-26T10:00:00Z',
        playCount: 14,
        mine,
        viewedByMe: false,
        playback: { url: `http://localhost:4173/media/${kind}.webm`, expiresAt: '2099-01-01T00:00:00Z' },
      },
    }),
  );
  await page.route('**/media/*.webm', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'video/webm',
      body: route.request().url().includes('portrait') ? portrait : landscape,
    }),
  );
  await page.route('**/api/practice-videos/31/views/me', (route) => route.fulfill({ status: 204 }));
  await page.route('**/api/practice-videos/31/plays', (route) => route.fulfill({ status: 204 }));
}

test.describe('휴대폰(375px)', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test('플레이어는 화면 폭을 가득 채운 검정이고 원본 비율(16:9)이며, 위 고정이다', async ({ page }) => {
    await mockDetail(page);
    await page.goto('/teams/7/videos/31');
    const player = page.getByTestId('video-player');
    await expect(player).toBeVisible();
    await expect(player).toHaveCSS('background-color', 'rgb(0, 0, 0)');
    await expect(player).toHaveCSS('position', 'sticky');
    const box = await boxOf(player);
    expect(box.x).toBe(0);
    expect(Math.round(box.width)).toBe(375);
    await expect.poll(async () => Math.round((await boxOf(player)).height)).toBe(211);
  });

  test('세로 영상은 높이가 화면의 60%를 넘지 않고, 코멘트 두 줄(112px) 자리를 남긴다', async ({ page }) => {
    await mockDetail(page, 'portrait');
    await page.goto('/teams/7/videos/31');
    const player = page.getByTestId('video-player');
    await expect(player).toBeVisible();
    await expect.poll(async () => (await boxOf(player)).height).toBeLessThanOrEqual(812 * 0.6 + 1);
    const comments = await boxOf(page.getByTestId('video-comments'));
    expect(812 - comments.y).toBeGreaterThanOrEqual(112);
  });

  test('위 표시줄 없이 뒤로 버튼이 영상 위에 겹쳐 있고, 진행 막대는 누르는 영역이 44px 이상이다', async ({ page }) => {
    await mockDetail(page);
    await page.goto('/teams/7/videos/31');
    const player = await boxOf(page.getByTestId('video-player'));
    const back = await boxOf(page.getByRole('button', { name: '뒤로' }));
    expect(back.y).toBeGreaterThanOrEqual(player.y);
    expect(back.y + back.height).toBeLessThanOrEqual(player.y + player.height);
    const slider = await boxOf(page.getByRole('slider', { name: '재생 위치' }));
    expect(slider.height).toBeGreaterThanOrEqual(44);
  });

  test('올린 사람이 아니면 더 보기 버튼이 없고, 올린 사람이면 영상 위에 있다', async ({ page }) => {
    await mockDetail(page);
    await page.goto('/teams/7/videos/31');
    await expect(page.getByTestId('video-player')).toBeVisible();
    await expect(page.getByRole('button', { name: '더 보기' })).toHaveCount(0);
    await page.unroute('**/api/practice-videos/31');
    await mockDetail(page, 'landscape', true);
    await page.reload();
    const more = await boxOf(page.getByRole('button', { name: '더 보기' }));
    const player = await boxOf(page.getByTestId('video-player'));
    expect(more.y + more.height).toBeLessThanOrEqual(player.y + player.height);
  });

  test('재생하면 3초 뒤 컨트롤이 숨고, 영상을 누르면 다시 보인다', async ({ page }) => {
    await mockDetail(page);
    await page.goto('/teams/7/videos/31');
    const player = page.getByTestId('video-player');
    await page.getByRole('button', { name: '재생' }).click();
    await expect(player).toHaveAttribute('data-controls', 'hidden', { timeout: 6_000 });
    await player.click();
    await expect(player).toHaveAttribute('data-controls', 'visible');
  });
});

test.describe('PC(1280px)', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('영상은 왼쪽, 코멘트는 오른쪽 380px이고 둘 사이는 24px, 영상 높이는 화면의 70% 이하다', async ({ page }) => {
    await mockDetail(page);
    await page.goto('/teams/7/videos/31');
    const player = page.getByTestId('video-player');
    await expect(player).toBeVisible();
    const video = await boxOf(player);
    const comments = await boxOf(page.getByTestId('video-comments'));
    expect(Math.round(comments.width)).toBe(380);
    expect(Math.round(comments.x - (video.x + video.width))).toBe(24);
    expect(video.x).toBeLessThan(comments.x);
    expect(video.height).toBeLessThanOrEqual(800 * 0.7 + 1);
    expect(comments.x + comments.width - video.x).toBeLessThanOrEqual(1200);
    await expect(player).toHaveCSS('border-radius', '12px');
  });
});
