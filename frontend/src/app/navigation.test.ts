import { describe, expect, it } from 'vitest';
import { navHref, navStateOf, teamIdFromPath } from './navigation';

// 내비게이션 규칙: DESIGN.md 6번 "내비게이션", 02_TeamSpace_spec.md의 "지금 팀"

describe('navStateOf: 화면 주소마다 내비게이션을 보일지, 어느 항목이 선택인지, 최상위 화면인지', () => {
  it.each([
    // 최상위 화면: 내비게이션 항목이 가리키는 화면
    ['/', 'home', true],
    ['/notifications', 'notifications', true],
    ['/teams/7/performances', 'performances', true],
    ['/teams/7/schedules', 'schedules', true],
    ['/teams/7', 'team', true],
    // 팀이 없을 때: 공연, 일정, 팀이 모두 이 화면으로 가고 "팀"이 선택이다
    ['/teams', 'team', true],
  ] as const)('%s는 %s 항목의 최상위 화면이다', (path, section, topLevel) => {
    expect(navStateOf(path)).toEqual({ section, topLevel });
  });

  it.each([
    // 공연에 속한 하위 화면
    ['/teams/7/performances/new', 'performances'],
    ['/teams/7/performances/3/videos', 'performances'],
    ['/teams/7/performances/3/songs', 'performances'],
    ['/teams/7/performances/3/members', 'performances'],
    ['/teams/7/performances/3/members/add', 'performances'],
    ['/teams/7/performances/3/videos/new', 'performances'],
    ['/teams/7/videos/12', 'performances'],
    ['/teams/7/videos/12/edit', 'performances'],
    ['/teams/7/videos/12/views', 'performances'],
    // 일정에 속한 하위 화면
    ['/teams/7/schedules/new', 'schedules'],
    ['/teams/7/schedules/5', 'schedules'],
    ['/teams/7/schedules/5/edit', 'schedules'],
    ['/teams/7/schedules/5/participants', 'schedules'],
    // 팀에 속한 하위 화면(연습실은 팀 탭에서 관리한다)
    ['/teams/7/practice-rooms', 'team'],
    ['/teams/7/practice-rooms/new', 'team'],
    ['/teams/7/practice-rooms/2', 'team'],
    ['/teams/7/practice-rooms/2/edit', 'team'],
    ['/teams/new', 'team'],
  ] as const)('%s는 %s 항목에 속한 하위 화면이다', (path, section) => {
    expect(navStateOf(path)).toEqual({ section, topLevel: false });
  });

  it.each(['/login', '/welcome', '/invite/abc123'])('%s에는 내비게이션이 없다', (path) => {
    expect(navStateOf(path)).toBeNull();
  });

  it('주소 끝의 / 는 없는 것과 같게 본다', () => {
    expect(navStateOf('/teams/7/performances/')).toEqual({ section: 'performances', topLevel: true });
  });
});

describe('navHref: 항목이 가리키는 주소', () => {
  it('지금 팀이 있으면 공연, 일정, 팀은 그 팀의 화면으로 간다', () => {
    expect(navHref('home', 7)).toBe('/');
    expect(navHref('performances', 7)).toBe('/teams/7/performances');
    expect(navHref('schedules', 7)).toBe('/teams/7/schedules');
    expect(navHref('notifications', 7)).toBe('/notifications');
    expect(navHref('team', 7)).toBe('/teams/7');
  });

  it('지금 팀이 없으면 공연, 일정, 팀은 모두 "팀이 없을 때" 화면으로 간다', () => {
    expect(navHref('home', null)).toBe('/');
    expect(navHref('performances', null)).toBe('/teams');
    expect(navHref('schedules', null)).toBe('/teams');
    expect(navHref('notifications', null)).toBe('/notifications');
    expect(navHref('team', null)).toBe('/teams');
  });
});

describe('teamIdFromPath: 화면 주소가 지금 팀을 정한다', () => {
  it.each([
    ['/teams/7', 7],
    ['/teams/7/performances/3/songs', 7],
    ['/teams/42/videos/12', 42],
  ])('%s의 팀은 %i이다', (path, teamId) => {
    expect(teamIdFromPath(path)).toBe(teamId);
  });

  it.each(['/', '/notifications', '/teams', '/teams/new', '/teams/abc', '/login'])(
    '%s에는 주소에 팀이 없다',
    (path) => {
      expect(teamIdFromPath(path)).toBeNull();
    },
  );
});
