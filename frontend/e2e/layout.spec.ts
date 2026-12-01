import { expect, test, type Page } from './fixtures';

// 실제 브라우저에서 화면 너비에 따른 배치를 확인한다. DESIGN.md 6번 "내비게이션", 7번 "휴대폰과 PC 대응", 3번 "글꼴"

const MOBILE = { width: 375, height: 812 };
const TABLET = { width: 768, height: 1024 };
const DESKTOP = { width: 1280, height: 800 };

async function gaps(page: Page, testId: string) {
  const box = await page.getByTestId(testId).boundingBox();
  const viewport = page.viewportSize();
  if (!box || !viewport) throw new Error(`${testId}를 찾지 못했다`);
  return { width: box.width, left: box.x, right: viewport.width - (box.x + box.width) };
}

test.describe('휴대폰(375px)', () => {
  test.use({ viewport: MOBILE });

  test('최상위 화면에서는 하단 내비게이션이 보이고 PC 위쪽 바는 보이지 않는다', async ({ page }) => {
    await page.goto('/teams/7/performances');
    await expect(page.getByTestId('bottom-nav')).toBeVisible();
    await expect(page.getByTestId('top-bar')).toBeHidden();
  });

  test('하단 내비게이션은 화면 맨 아래에 붙어 있고 높이는 56px이다(safe-area 제외)', async ({ page }) => {
    await page.goto('/teams/7/performances');
    const box = await page.getByTestId('bottom-nav').boundingBox();
    expect(box).not.toBeNull();
    expect(Math.round(box!.y + box!.height)).toBe(MOBILE.height);
    expect(Math.round(box!.height)).toBe(56);
  });

  test('내용은 화면 좌우 여백 16px 안에 둔다', async ({ page }) => {
    await page.goto('/teams/7/performances');
    const g = await gaps(page, 'content-column');
    expect(Math.round(g.left)).toBe(16);
    expect(Math.round(g.right)).toBe(16);
  });
});

test.describe('태블릿(768px)', () => {
  test.use({ viewport: TABLET });

  test('휴대폰 배치를 가운데 640px 열로 두고 하단 내비게이션을 쓴다', async ({ page }) => {
    await page.goto('/teams/7/performances');
    await expect(page.getByTestId('bottom-nav')).toBeVisible();
    await expect(page.getByTestId('top-bar')).toBeHidden();
    const g = await gaps(page, 'content-column');
    expect(Math.round(g.width)).toBe(640);
    expect(Math.abs(g.left - g.right)).toBeLessThanOrEqual(1);
  });
});

test.describe('PC(1280px)', () => {
  test.use({ viewport: DESKTOP });

  test('PC 위쪽 바가 맨 위에 보이고 하단 내비게이션은 보이지 않는다', async ({ page }) => {
    await page.goto('/teams/7/performances');
    await expect(page.getByTestId('top-bar')).toBeVisible();
    await expect(page.getByTestId('bottom-nav')).toBeHidden();
    const box = await page.getByTestId('top-bar').boundingBox();
    expect(Math.round(box!.y)).toBe(0);
    expect(Math.round(box!.height)).toBe(56);
  });

  test('위쪽 바의 안쪽은 최대 1200px로 화면 가운데에 좌우 대칭이다', async ({ page }) => {
    await page.goto('/teams/7/performances');
    const g = await gaps(page, 'top-bar-inner');
    expect(Math.round(g.width)).toBe(1200);
    expect(Math.abs(g.left - g.right)).toBeLessThanOrEqual(1);
  });

  for (const path of ['/', '/notifications', '/teams/7', '/teams/7/performances/3/songs', '/teams/7/schedules/5']) {
    test(`${path}: 내용 열은 640px로 화면 가운데에 좌우 대칭이다`, async ({ page }) => {
      await page.goto(path);
      const g = await gaps(page, 'content-column');
      expect(Math.round(g.width)).toBe(640);
      expect(Math.abs(g.left - g.right)).toBeLessThanOrEqual(1);
    });
  }

  test('영상 상세의 내용은 최대 1200px로 화면 가운데에 좌우 대칭이다', async ({ page }) => {
    await page.goto('/teams/7/videos/12');
    const g = await gaps(page, 'content-column');
    expect(Math.round(g.width)).toBe(1200);
    expect(Math.abs(g.left - g.right)).toBeLessThanOrEqual(1);
  });

  test('하위 화면에서도 위쪽 바가 그대로 보인다', async ({ page }) => {
    await page.goto('/teams/7/schedules/5/edit');
    await expect(page.getByTestId('top-bar')).toBeVisible();
  });
});

test.describe('글꼴', () => {
  test.use({ viewport: MOBILE });

  test('Pretendard를 쓰고, 글꼴 파일은 모두 이 사이트에서 받는다', async ({ page, baseURL }) => {
    const fontRequests: string[] = [];
    page.on('request', (req) => {
      if (req.resourceType() === 'font') fontRequests.push(req.url());
    });
    await page.goto('/teams/7/performances');
    // 로그인 확인이 끝나 글자가 그려진 뒤에 글꼴을 받으므로, 화면 제목이 보일 때까지 기다린다
    await expect(page.getByRole('heading', { name: '공연', level: 1 })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);

    const family = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
    expect(family.startsWith('"Pretendard Variable"')).toBe(true);

    expect(fontRequests.length).toBeGreaterThan(0);
    const origin = new URL(baseURL!).origin;
    for (const url of fontRequests) expect(new URL(url).origin).toBe(origin);
  });
});
