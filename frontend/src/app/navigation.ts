// 내비게이션 규칙: DESIGN.md 6번 "내비게이션", 02_TeamSpace_spec.md의 "지금 팀"

export type NavSection = 'home' | 'performances' | 'schedules' | 'notifications' | 'team';

export interface NavState {
  /** 선택으로 보여 줄 항목. 어느 항목에도 속하지 않으면(찾을 수 없음) null */
  section: NavSection | null;
  /** 항목이 가리키는 화면 자체인지. 최상위 화면에서만 하단 내비게이션을 보인다 */
  topLevel: boolean;
}

export const NAV_SECTIONS: readonly NavSection[] = ['home', 'performances', 'schedules', 'notifications', 'team'];

export const NAV_LABELS: Record<NavSection, string> = {
  home: '홈',
  performances: '공연',
  schedules: '일정',
  notifications: '알림',
  team: '팀',
};

const ID = '\\d+';
const TEAM = `/teams/${ID}`;

/** 내비게이션이 없는 화면: 로그인, 이름 확인, 초대 확인 */
const NO_NAV = [/^\/login$/, /^\/welcome$/, /^\/invite\/[^/]+$/];

/** [주소 모양, 속한 항목, 최상위 화면인지] */
const RULES: ReadonlyArray<readonly [RegExp, NavSection, boolean]> = [
  [/^\/$/, 'home', true],
  [/^\/notifications$/, 'notifications', true],
  [/^\/teams$/, 'team', true],
  [/^\/teams\/new$/, 'team', false],
  [new RegExp(`^${TEAM}$`), 'team', true],
  [new RegExp(`^${TEAM}/performances$`), 'performances', true],
  [new RegExp(`^${TEAM}/performances/(new|${ID})(/.*)?$`), 'performances', false],
  [new RegExp(`^${TEAM}/videos/${ID}(/.*)?$`), 'performances', false],
  [new RegExp(`^${TEAM}/schedules$`), 'schedules', true],
  [new RegExp(`^${TEAM}/schedules/.+$`), 'schedules', false],
  [new RegExp(`^${TEAM}/practice-rooms(/.*)?$`), 'team', false],
];

function normalize(pathname: string): string {
  return pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
}

/** 화면 주소의 내비게이션 상태. 내비게이션이 없는 화면이면 null */
export function navStateOf(pathname: string): NavState | null {
  const path = normalize(pathname);
  if (NO_NAV.some((re) => re.test(path))) return null;
  for (const [re, section, topLevel] of RULES) {
    if (re.test(path)) return { section, topLevel };
  }
  return { section: null, topLevel: false };
}

/** 항목이 가리키는 주소. 지금 팀이 없으면 공연, 일정, 팀은 "팀이 없을 때" 화면으로 간다 */
export function navHref(section: NavSection, teamId: number | null): string {
  switch (section) {
    case 'home':
      return '/';
    case 'notifications':
      return '/notifications';
    case 'performances':
      return teamId === null ? '/teams' : `/teams/${teamId}/performances`;
    case 'schedules':
      return teamId === null ? '/teams' : `/teams/${teamId}/schedules`;
    case 'team':
      return teamId === null ? '/teams' : `/teams/${teamId}`;
  }
}

/** 화면 주소가 정하는 지금 팀. 주소에 팀이 없으면 null */
export function teamIdFromPath(pathname: string): number | null {
  const match = /^\/teams\/(\d+)(?:\/|$)/.exec(pathname);
  if (!match) return null;
  const id = Number(match[1]);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}
