import { describe, expect, it } from 'vitest';
import { rememberedTeamId, rememberTeam, resolveTeamId } from './currentTeam';

// 02_TeamSpace_spec.md "지금 팀"

const teams = [
  { id: 7, name: '블랙홀', myRole: 'LEADER' as const },
  { id: 9, name: '브레이킹 크루', myRole: 'MEMBER' as const },
];

describe('마지막으로 들어간 팀을 이 기기에 계정마다 기억한다', () => {
  it('기억한 팀을 다시 읽는다', () => {
    rememberTeam(42, 9);
    expect(rememberedTeamId(42)).toBe(9);
  });

  it('계정마다 따로 기억한다', () => {
    rememberTeam(42, 9);
    rememberTeam(43, 7);
    expect(rememberedTeamId(42)).toBe(9);
    expect(rememberedTeamId(43)).toBe(7);
  });

  it('기억한 팀이 없으면 null이다', () => {
    expect(rememberedTeamId(42)).toBeNull();
  });
});

describe('resolveTeamId: 지금 팀 정하기', () => {
  it('주소에 팀이 있으면 그 팀이다(주소가 지금 팀을 정한다)', () => {
    rememberTeam(42, 9);
    expect(resolveTeamId({ pathTeamId: 7, accountId: 42, teams })).toBe(7);
  });

  it('주소에 팀이 없으면 기억한 팀이다', () => {
    rememberTeam(42, 9);
    expect(resolveTeamId({ pathTeamId: null, accountId: 42, teams })).toBe(9);
  });

  it('기억한 팀이 내 팀 목록에 없으면(나갔거나 추방됨) 첫 팀이다', () => {
    rememberTeam(42, 11);
    expect(resolveTeamId({ pathTeamId: null, accountId: 42, teams })).toBe(7);
  });

  it('기억한 팀이 없으면 첫 팀이다', () => {
    expect(resolveTeamId({ pathTeamId: null, accountId: 42, teams })).toBe(7);
  });

  it('팀이 하나도 없으면 null이다("팀이 없을 때" 화면으로 간다)', () => {
    rememberTeam(42, 9);
    expect(resolveTeamId({ pathTeamId: null, accountId: 42, teams: [] })).toBeNull();
  });

  it('팀 목록을 아직 받지 못했으면 기억한 팀을 쓴다', () => {
    rememberTeam(42, 9);
    expect(resolveTeamId({ pathTeamId: null, accountId: 42, teams: undefined })).toBe(9);
  });

  it('로그인하지 않았으면 기억한 팀을 읽지 않는다', () => {
    rememberTeam(42, 9);
    expect(resolveTeamId({ pathTeamId: null, accountId: null, teams })).toBe(7);
  });
});
