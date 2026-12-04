import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { mock, type Mode } from './auditMock';

// 화면 점검: 모든 화면에서 가로 스크롤, 이름 없는 요소, 누르는 영역 44×44, axe 위반, 루트 글자 200%의 가로 스크롤을 잰다.
// 백엔드 없이 가짜 서버로 돈다. DESIGN.md 11번(접근성), 13번(점검 항목)

interface Screen {
  name: string;
  path: string;
  mode?: Mode;
  /** 이 요소가 나타나면 화면이 준비된 것이다 */
  wait?: string;
}

const SCREENS: Screen[] = [
  { name: 'login', path: '/login', mode: 'anon' },
  { name: 'welcome', path: '/welcome' },
  { name: 'invite', path: '/invite/abc123' },
  { name: 'home', path: '/' },
  { name: 'notifications', path: '/notifications' },
  { name: 'no-team', path: '/teams', mode: 'noTeam' },
  { name: 'team-new', path: '/teams/new' },
  { name: 'team-tab-leader', path: '/teams/7' },
  { name: 'team-tab-member', path: '/teams/7', mode: 'member' },
  { name: 'performances', path: '/teams/7/performances' },
  { name: 'performance-new', path: '/teams/7/performances/new' },
  { name: 'performance-videos', path: '/teams/7/performances/3/videos' },
  { name: 'performance-songs', path: '/teams/7/performances/3/songs' },
  { name: 'performance-members', path: '/teams/7/performances/3/members' },
  { name: 'video-new', path: '/teams/7/performances/3/videos/new' },
  { name: 'members-add', path: '/teams/7/performances/3/members/add' },
  { name: 'video-detail', path: '/teams/7/videos/31', wait: '[data-testid=video-player]' },
  { name: 'video-detail-mine', path: '/teams/7/videos/29', wait: '[data-testid=video-player]' },
  { name: 'video-edit', path: '/teams/7/videos/29/edit' },
  { name: 'video-views', path: '/teams/7/videos/29/views' },
  { name: 'schedules', path: '/teams/7/schedules' },
  { name: 'schedule-new', path: '/teams/7/schedules/new' },
  { name: 'schedule-detail', path: '/teams/7/schedules/12' },
  { name: 'schedule-edit', path: '/teams/7/schedules/12/edit' },
  { name: 'schedule-participants', path: '/teams/7/schedules/12/participants' },
  { name: 'rooms', path: '/teams/7/practice-rooms' },
  { name: 'room-new', path: '/teams/7/practice-rooms/new' },
  { name: 'room-detail', path: '/teams/7/practice-rooms/3' },
  { name: 'room-edit', path: '/teams/7/practice-rooms/3/edit' },
];

const VIEWPORTS = [
  { key: '375x667', width: 375, height: 667 },
  { key: '1280x800', width: 1280, height: 800 },
];

async function open(page: Page, screen: Screen) {
  await mock(page, screen.mode ?? 'authed');
  await page.goto(screen.path);
  await page.waitForLoadState('networkidle').catch(() => {});
  if (screen.wait) await page.waitForSelector(screen.wait, { timeout: 8000 }).catch(() => {});
  // 화면 전환과 뼈대 화면이 끝날 때까지
  await page.waitForTimeout(700);
}

function hasHorizontalScroll(page: Page) {
  return page.evaluate(() => {
    const root = document.documentElement;
    return root.scrollWidth > root.clientWidth + 1 || document.body.scrollWidth > root.clientWidth + 1;
  });
}

const INTERACTIVE =
  'a[href],button,input:not([type=hidden]),select,textarea,[role=button],[role=slider],[role=tab],[role=menuitem],[role=checkbox],[role=radio],[role=switch],[role=option]';

/** 이름이 없는 버튼, 입력칸, 링크의 설명 */
function nameless(page: Page) {
  return page.evaluate((selector) => {
    const out: string[] = [];
    document.querySelectorAll(selector).forEach((el) => {
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      if (el.closest('[aria-hidden=true]')) return;
      const labelled = (el as HTMLInputElement).labels?.length
        ? (el as HTMLInputElement).labels![0].innerText.trim()
        : '';
      const name = (
        el.getAttribute('aria-label') ||
        el.getAttribute('aria-labelledby') ||
        (el as HTMLElement).innerText ||
        labelled ||
        el.getAttribute('title') ||
        ''
      ).trim();
      if (!name) out.push(`${el.tagName.toLowerCase()} ${(el.getAttribute('class') ?? '').slice(0, 30)}`);
    });
    return out;
  }, INTERACTIVE);
}

/**
 * 누르는 영역이 44×44 미만인 요소. 보이는 크기가 작아도, 가운데 44×44 영역의 네 모서리 안쪽을 눌러
 * 그 요소가 눌리면 통과한다. 문장 속 링크는 뺀다(WCAG 2.5.8 예외).
 */
function smallTargets(page: Page) {
  return page.evaluate((selector) => {
    const out: string[] = [];
    document.querySelectorAll(selector).forEach((el) => {
      const cs = getComputedStyle(el);
      let rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0 || cs.visibility === 'hidden') return;
      if (rect.width >= 43.5 && rect.height >= 43.5) return;
      // 화면에서 가려 둔 입력칸(파일 선택 등)은 누르는 대상이 아니다
      if (rect.width <= 1 && rect.height <= 1) return;
      // 문장 속 링크: 같은 줄에 다른 글자가 이어지는 인라인 링크
      if (el.tagName === 'A' && cs.display === 'inline') return;
      el.scrollIntoView({ block: 'center', inline: 'center' });
      rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const hit = (x: number, y: number) => {
        const found = document.elementFromPoint(x, y);
        return !!found && el.contains(found);
      };
      const inset = 1;
      const ok = [
        [cx - 22 + inset, cy - 22 + inset],
        [cx + 22 - inset, cy - 22 + inset],
        [cx - 22 + inset, cy + 22 - inset],
        [cx + 22 - inset, cy + 22 - inset],
      ].every(([x, y]) => hit(x, y));
      if (!ok) {
        const label = (el.getAttribute('aria-label') || (el as HTMLElement).innerText || '').trim().slice(0, 24);
        out.push(`${el.tagName.toLowerCase()} "${label}" ${Math.round(rect.width)}x${Math.round(rect.height)}`);
      }
    });
    return out;
  }, INTERACTIVE);
}

for (const viewport of VIEWPORTS) {
  test.describe(`화면 점검 ${viewport.key}`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    for (const screen of SCREENS) {
      test(screen.name, async ({ page }) => {
        await open(page, screen);

        expect.soft(await hasHorizontalScroll(page), '가로 스크롤이 생긴다').toBe(false);
        expect.soft(await nameless(page), '이름 없는 버튼, 입력칸, 링크').toEqual([]);
        expect.soft(await smallTargets(page), '누르는 영역이 44×44 미만').toEqual([]);

        const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
        expect
          .soft(
            axe.violations.map((v) => `${v.id}: ${v.nodes[0]?.html.slice(0, 100)}`),
            'axe 위반',
          )
          .toEqual([]);
      });
    }
  });
}

test.describe('루트 글자 200% 375×667', () => {
  test.use({ viewport: { width: 375, height: 667 } });

  for (const screen of SCREENS) {
    test(screen.name, async ({ page }) => {
      await page.addInitScript(() => {
        document.addEventListener('DOMContentLoaded', () => {
          const style = document.createElement('style');
          style.textContent = 'html{font-size:200% !important}';
          document.head.appendChild(style);
        });
      });
      await open(page, screen);
      expect(await hasHorizontalScroll(page), '가로 스크롤이 생긴다').toBe(false);
    });
  }
});
