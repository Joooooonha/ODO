import { queryOptions } from '@tanstack/react-query';
import { api } from '../api/http';

// 지금 팀. 02_TeamSpace_spec.md "지금 팀"

export type TeamRole = 'LEADER' | 'MEMBER';

/** GET /api/teams의 한 항목 */
export interface MyTeam {
  id: number;
  name: string;
  myRole: TeamRole;
}

/** 내 팀 목록. 들어온 순서(오래된 것부터) */
export const myTeamsQuery = queryOptions({
  queryKey: ['teams'],
  queryFn: () => api<MyTeam[]>('/api/teams'),
});

const storageKey = (accountId: number) => `odo.lastTeam.${accountId}`;

/** 마지막으로 들어간 팀을 이 기기에 계정마다 기억한다 */
export function rememberTeam(accountId: number, teamId: number): void {
  try {
    localStorage.setItem(storageKey(accountId), String(teamId));
  } catch {
    // 저장소를 쓸 수 없으면(사생활 보호 모드 등) 기억하지 않는다
  }
}

export function rememberedTeamId(accountId: number): number | null {
  try {
    const id = Number(localStorage.getItem(storageKey(accountId)));
    return Number.isSafeInteger(id) && id > 0 ? id : null;
  } catch {
    return null;
  }
}

/**
 * 지금 팀을 정한다.
 * 1. 주소에 팀이 있으면 그 팀(주소가 지금 팀을 정한다)
 * 2. 기억한 팀이 내 팀 목록에 있으면 그 팀
 * 3. 아니면 내 팀 목록의 첫 팀, 팀이 없으면 null("팀이 없을 때")
 * 팀 목록을 아직 받지 못했으면 기억한 팀을 쓴다.
 */
export function resolveTeamId({
  pathTeamId,
  accountId,
  teams,
}: {
  pathTeamId: number | null;
  accountId: number | null;
  teams: readonly Pick<MyTeam, 'id'>[] | undefined;
}): number | null {
  if (pathTeamId !== null) return pathTeamId;
  const remembered = accountId === null ? null : rememberedTeamId(accountId);
  if (!teams) return remembered;
  if (remembered !== null && teams.some((team) => team.id === remembered)) return remembered;
  return teams[0]?.id ?? null;
}
