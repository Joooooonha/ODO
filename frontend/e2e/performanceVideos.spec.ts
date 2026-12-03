import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';

// 영상 탭과 영상 올리기의 모양. 08_PracticeVideo_spec.md 화면 섹션, DESIGN.md 6번(목록 행, 업로드 중 표시, 상태 칩), 7번

const MOBILE = { width: 375, height: 812 };

async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('요소를 찾지 못했다');
  return box;
}

const video = (id: number, title: string, uploadedAt: string, extra = {}) => ({
  id,
  songId: 13,
  songName: 'Supernova',
  title,
  uploaderAccountId: 50,
  uploaderName: '김서연',
  status: 'READY',
  uploadedAt,
  playCount: 14,
  mine: false,
  viewedByMe: false,
  ...extra,
});

async function mockVideos(page: Page, items: object[]) {
  await page.route('**/api/teams', (route) => route.fulfill({ json: [{ id: 7, name: '블랙홀', myRole: 'LEADER' }] }));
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
  await page.route('**/api/performances/3/practice-videos**', (route) =>
    route.fulfill({ json: { items, nextCursor: null } }),
  );
}

test.describe('휴대폰(375px)', () => {
  test.use({ viewport: MOBILE });

  test('영상 탭: 날짜 묶음은 흰색이고 묶음 사이 12px, 행 높이 44px 이상, 아래 고정 버튼이 마지막 행을 가리지 않는다', async ({
    page,
  }) => {
    const items = Array.from({ length: 12 }, (_, i) =>
      video(100 + i, `연습 ${i + 1}`, `2026-11-${String(10 + i).padStart(2, '0')}T10:00:00Z`),
    );
    await mockVideos(page, items);
    await page.goto('/teams/7/performances/3/videos');
    const regions = page.getByRole('region', { name: /11월/ });
    await expect(regions.first()).toBeVisible();
    await expect(regions.first()).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    const a = await boxOf(regions.nth(0));
    const b = await boxOf(regions.nth(1));
    expect(Math.round(b.y - (a.y + a.height))).toBe(12);
    const row = await boxOf(page.getByRole('link', { name: /연습 12/ }));
    expect(row.height).toBeGreaterThanOrEqual(44);

    const last = page.getByRole('link', { name: /^연습 1 / });
    await last.scrollIntoViewIfNeeded();
    const lastBox = await boxOf(last);
    const bottom = await boxOf(page.getByRole('link', { name: '영상 올리기' }));
    expect(lastBox.y + lastBox.height).toBeLessThanOrEqual(bottom.y + 1);
  });

  test('올리는 중(서버 기준): 칩 "업로드 중"과 "올리기 취소"만 보이고 진행 막대는 없다', async ({ page }) => {
    await mockVideos(page, [video(40, '올리는 영상', '2026-11-30T05:00:00Z', { status: 'UPLOADING', mine: true })]);
    await page.goto('/teams/7/performances/3/videos');
    const group = page.getByRole('region', { name: /올리는 중/ });
    await expect(group).toBeVisible();
    // 진행률을 아는 건 이 기기에서 올릴 때뿐이라, 서버에서 온 행에는 막대가 없다(칩 "업로드 중"만)
    await expect(group.getByText('업로드 중')).toBeVisible();
    await expect(group.getByRole('progressbar')).toHaveCount(0);
    await expect(group.getByRole('button', { name: '올리기 취소' })).toBeVisible();
  });

  test('영상 올리기: 파일 고르기와 "영상 올리기" 버튼이 아래 고정이고, 곡 칸은 누르는 영역이 44px 이상이다', async ({
    page,
  }) => {
    await mockVideos(page, []);
    await page.route('**/api/performances/3/songs', (route) =>
      route.fulfill({
        json: [
          { id: 12, performanceId: 3, name: 'Hype Boy', directorAccountId: 42, directorName: '박준하', mine: true },
        ],
      }),
    );
    await page.goto('/teams/7/performances/3/videos/new');
    const submit = page.getByRole('button', { name: '영상 올리기' });
    await expect(submit).toBeVisible();
    const box = await boxOf(submit);
    expect(Math.round(box.y + box.height)).toBeLessThanOrEqual(812);
    expect(box.y).toBeGreaterThan(500);
    const song = await boxOf(page.getByRole('combobox', { name: '곡' }));
    expect(song.height).toBeGreaterThanOrEqual(44);
  });
});
