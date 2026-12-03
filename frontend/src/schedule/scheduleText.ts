import { formatDeadline } from '../time/format';
import type { ChipTone } from '../ui/StatusChip';
import type { MyStatus, ScheduleItem, Vote } from './scheduleApi';

/** 14500 → "14,500원" */
export function formatWon(amount: number): string {
  return `${amount.toLocaleString('ko-KR')}원`;
}

/** 참여 인원: 정원이 있으면 5/8명 참여, 없으면 5명 참여 */
export function formatHeadcount(confirmed: number, capacity: number | null): string {
  return capacity === null ? `${confirmed}명 참여` : `${confirmed}/${capacity}명 참여`;
}

/** 목록에서 내 상태를 한 칩으로. 선택 참여자는 투표와 마감 여부로 가른다 */
export function myStatusChip(item: ScheduleItem, now: Date): { text: string; tone: ChipTone } | null {
  const status: MyStatus = item.myStatus;
  if (status === 'REQUIRED') return { text: '필수', tone: 'neutral' };
  if (status === 'EXCLUDED') return { text: '제외', tone: 'neutral' };
  const vote: Vote | null = item.myVote;
  if (vote === 'YES') return { text: '참여', tone: 'success' };
  if (vote === 'NO') return { text: '불참', tone: 'neutral' };
  if (!item.votingEnabled) return null;
  const open = item.voteDeadline !== null && !formatDeadline(item.voteDeadline, now).closed;
  return { text: open ? '투표 전' : '투표 안 함', tone: 'neutral' };
}
