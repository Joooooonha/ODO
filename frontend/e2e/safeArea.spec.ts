import { expect, test, type Page } from '@playwright/test';
import { mock, type Mode } from './auditMock';

// 상태 표시줄과 홈 표시줄이 화면을 덮는 휴대폰(15_MobileApp_spec.md "화면별 구성"의 상태 표시줄).
// 시계가 있는 위쪽 띠는 그 화면의 바탕색만 보이고, 스크롤해도 글자가 지나가지 않는다.

const INSETS = { top: 50, bottom: 34 };
const WIDTH = 375;

const WHITE = '#FFFFFF';
const GRAY = '#F5F5F5';
const BLACK = '#000000';

interface Screen {
  name: string;
  path: string;
  color: string;
  mode?: Mode;
  /** 이 요소가 나타나면 화면이 준비된 것이다 */
  ready: string;
  /** 갱신이 503이라 화면을 불러오지 못한다 */
  unavailable?: boolean;
  scroll?: boolean;
}

const testId = (id: string) => `[data-testid=${id}]`;

const SCREENS: Screen[] = [
  { name: 'login', path: '/login', mode: 'anon', color: WHITE, ready: testId('screen-login') },
  { name: 'welcome', path: '/welcome', color: WHITE, ready: testId('screen-welcome') },
  { name: 'invite', path: '/invite/abc123', color: WHITE, ready: testId('screen-invite') },
  { name: 'home', path: '/', color: GRAY, ready: testId('screen-home') },
  { name: 'notifications', path: '/notifications', color: GRAY, ready: testId('screen-notifications') },
  { name: 'no-team', path: '/teams', mode: 'noTeam', color: GRAY, ready: testId('screen-no-team') },
  { name: 'not-found', path: '/nope', color: WHITE, ready: testId('screen-not-found') },
  { name: 'unavailable', path: '/', unavailable: true, color: WHITE, ready: 'text=불러오지 못했어요' },
  { name: 'team-new', path: '/teams/new', color: WHITE, ready: testId('screen-team-new') },
  { name: 'team-tab', path: '/teams/7', color: GRAY, ready: testId('screen-team') },
  {
    name: 'performance-videos',
    path: '/teams/7/performances/3/videos',
    color: GRAY,
    ready: testId('screen-performance-videos'),
  },
  { name: 'schedules', path: '/teams/7/schedules', color: GRAY, ready: testId('screen-schedules') },
  { name: 'video-detail', path: '/teams/7/videos/31', color: BLACK, ready: testId('video-player'), scroll: false },
];

async function open(page: Page, screen: Pick<Screen, 'path' | 'mode' | 'ready' | 'unavailable'>) {
  await mock(page, screen.mode ?? 'authed');
  if (screen.unavailable) {
    await page.route('**/api/auth/refresh', (route) => route.fulfill({ status: 503, json: { code: 'SERVER_BUSY' } }));
  }
  await page.goto(screen.path);
  await page.locator(screen.ready).first().waitFor();
  await page.waitForLoadState('networkidle').catch(() => {});
  // 화면 전환과 뼈대 화면이 끝날 때까지
  await page.waitForTimeout(700);
}

const safeAreaTop = (page: Page) =>
  page.evaluate(() => {
    const probe = document.body.appendChild(document.createElement('div'));
    probe.style.paddingTop = 'env(safe-area-inset-top)';
    const value = getComputedStyle(probe).paddingTop;
    probe.remove();
    return value;
  });

/** 위쪽 띠에서 바탕색과 다른(채널마다 2 넘게) 픽셀의 수 */
async function foreignPixels(page: Page, color: string) {
  const png = await page.screenshot({ clip: { x: 0, y: 0, width: WIDTH, height: INSETS.top } });
  return page.evaluate(
    async ({ data, color }) => {
      const image = new Image();
      image.src = `data:image/png;base64,${data}`;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext('2d')!;
      context.drawImage(image, 0, 0);
      const pixels = context.getImageData(0, 0, image.width, image.height).data;
      const expected = [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16));
      let count = 0;
      for (let at = 0; at < pixels.length; at += 4) {
        if (expected.some((value, channel) => Math.abs(pixels[at + channel]! - value) > 2)) count += 1;
      }
      return count;
    },
    { data: png.toString('base64'), color },
  );
}

/** 아래로 300px 스크롤한다. 그만큼 길지 않은 화면은 본문 아래에 글자가 있는 요소를 더한다 */
async function scrollDown(page: Page) {
  await page.evaluate(() => {
    if (document.documentElement.scrollHeight - window.innerHeight < 300) {
      const filler = document.createElement('div');
      filler.style.cssText = 'height:1200px;overflow:hidden;line-height:20px';
      filler.textContent = '스크롤 확인용 글자 '.repeat(1200);
      document.querySelector('[data-testid=content-column]')!.appendChild(filler);
    }
    window.scrollTo(0, 300);
  });
  await page.waitForTimeout(400);
  expect(await page.evaluate(() => window.scrollY), '스크롤되지 않았다').toBe(300);
}

/** 안전 영역이 없을 때 홈의 첫 내용 위치 */
const HOME_TOP = 32;

/** 맨 위에 있을 때 팀 바꾸기 상단 바의 높이(DESIGN.md 6번 "상단 바") */
const TEAM_BAR_HEIGHT = 76;

async function homeTop(page: Page) {
  const box = await page
    .locator(`${testId('screen-home')} h2`)
    .first()
    .boundingBox();
  return box?.y;
}

test.use({ viewport: { width: WIDTH, height: 667 } });

test.describe('안전 영역이 있는 휴대폰', () => {
  test.beforeEach(async ({ page }) => {
    const session = await page.context().newCDPSession(page);
    await session.send('Emulation.setSafeAreaInsetsOverride', { insets: INSETS });
  });

  for (const screen of SCREENS) {
    test(`${screen.name}: 위쪽 띠에 바탕색만 보인다`, async ({ page }) => {
      await open(page, screen);
      // 흉내 낸 안전 영역이 먹지 않으면 통과해도 뜻이 없다
      expect(await safeAreaTop(page), '안전 영역이 적용되지 않았다').toBe(`${INSETS.top}px`);
      expect.soft(await foreignPixels(page, screen.color), '처음 화면').toBe(0);
      if (screen.scroll === false) return;
      await scrollDown(page);
      expect.soft(await foreignPixels(page, screen.color), '스크롤한 뒤').toBe(0);
    });
  }

  test('내용은 위쪽 띠의 높이만큼만 내려간다', async ({ page }) => {
    await open(page, { path: '/', ready: testId('screen-home') });
    expect(await homeTop(page), '홈의 첫 내용').toBe(HOME_TOP + INSETS.top);

    // 상단 바는 스스로 위쪽 띠를 채우므로 화면 맨 위에서 시작한다
    await page.goto('/teams/new');
    await page.locator(testId('screen-team-new')).waitFor();
    expect((await page.getByTestId('page-header').boundingBox())?.y, '상단 바').toBe(0);
  });

  // 팀 바꾸기 상단 바도 위쪽 띠를 스스로 채운다. 여백이 두 번 들어가면 내용이 더 내려간다
  test('팀 바꾸기 상단 바가 있는 화면의 내용은 상단 바 바로 아래에서 시작한다', async ({ page }) => {
    await open(page, { path: '/teams/7', ready: testId('screen-team') });
    expect((await page.getByTestId('team-bar').boundingBox())?.y, '상단 바').toBe(0);
    expect((await page.getByTestId('screen-team').boundingBox())?.y, '첫 내용').toBe(TEAM_BAR_HEIGHT + INSETS.top);
  });

  // 상단 바는 팀 목록을 받은 뒤에 그려지지만, 자리는 그전부터 잡아 둔다
  for (const { name, fail } of [
    { name: '늦게 받아도', fail: false },
    { name: '받지 못해도', fail: true },
  ]) {
    test(`팀 목록을 ${name} 내용의 위치가 같다`, async ({ page }) => {
      await mock(page, 'authed');
      let release = () => {};
      const held = new Promise<void>((resolve) => (release = resolve));
      await page.route(/\/api\/teams$/, async (route) => {
        if (fail) return route.fulfill({ status: 500, json: { code: 'SERVER_ERROR' } });
        await held;
        return route.fallback();
      });
      await page.goto('/teams/7');
      const content = page.getByTestId('content-column');
      await content.waitFor();
      await page.waitForTimeout(700);
      await expect(page.getByTestId('team-bar')).toHaveCount(0);
      expect((await content.boundingBox())?.y, '팀 목록이 없을 때').toBe(TEAM_BAR_HEIGHT + INSETS.top);

      if (fail) return;
      release();
      await page.getByTestId('team-bar').waitFor();
      expect((await content.boundingBox())?.y, '팀 목록을 받은 뒤').toBe(TEAM_BAR_HEIGHT + INSETS.top);
    });
  }

  test('상단 바가 없는 화면에서도 연결 끊김 안내가 시계에 가리지 않는다', async ({ page }) => {
    await open(page, { path: '/', ready: testId('screen-home') });
    await scrollDown(page);
    await page.context().setOffline(true);
    const notice = page.getByText('인터넷 연결이 끊겼어요');
    await expect(notice).toBeInViewport();
    expect((await notice.boundingBox())!.y).toBeGreaterThanOrEqual(INSETS.top);
  });
});

// 안전 영역이 없는 웹 브라우저의 배치는 바뀌지 않는다
test('안전 영역이 0이면 홈의 첫 내용 위치가 그대로다', async ({ page }) => {
  await open(page, { path: '/', ready: testId('screen-home') });
  expect(await homeTop(page)).toBe(HOME_TOP);
});

// iOS는 html에 정한 값만 화면 전체에 적용한다. body에만 두면 끝에서 더 밀 때 하단 내비게이션까지 함께 움직인다
test('화면 끝에서 더 밀어도 화면 전체가 따라 움직이지 않는다', async ({ page }) => {
  await open(page, { path: '/', ready: testId('screen-home') });
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).overscrollBehaviorY)).toBe('none');
});
