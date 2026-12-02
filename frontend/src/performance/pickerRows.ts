import type { TeamMember } from '../team/teamApi';

/** 명단 고르기의 한 행. 팀장은 명단 체크가 고정이다 */
export interface PickerRow {
  accountId: number;
  name: string;
  generation: number | null;
  isLeader: boolean;
  /** 명단에 넣을지 */
  listed: boolean;
  /** 디렉터로 정할지 */
  director: boolean;
}

/** 팀원 목록에서 명단 고르기의 처음 상태를 만든다: 팀장은 명단에 있고 디렉터로 미리 체크, 나머지는 비어 있다 */
export function initialPickerRows(members: readonly TeamMember[]): PickerRow[] {
  return members.map((member) => ({
    accountId: member.accountId,
    name: member.name,
    generation: member.generation,
    isLeader: member.role === 'LEADER',
    listed: member.role === 'LEADER',
    director: member.role === 'LEADER',
  }));
}

/** 목록이 바뀌어 다시 불러왔을 때, 아직 있는 사람의 고른 것은 지키고 목록만 맞춘다 */
export function syncPickerRows(current: readonly PickerRow[], next: readonly PickerRow[]): PickerRow[] {
  return next.map((row) => current.find((c) => c.accountId === row.accountId) ?? row);
}
