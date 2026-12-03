import { ApiError } from '../api/http';
import {
  CAPACITY_BELOW_ERROR,
  CAPACITY_ERROR,
  DEADLINE_ERROR,
  DURATION_ERROR,
  MEMO_ERROR,
  PRACTICE_ROOM_ERROR,
  START_ERROR,
  TITLE_ERROR,
} from './scheduleInput';

// 서버가 일정 입력을 거절했을 때 어느 칸 아래에 어떤 문구를 보일지. 03_Schedule_spec.md "상태별 화면"

const FIELD_ERRORS: Record<string, [string, string]> = {
  INVALID_SCHEDULE_TITLE: ['title', TITLE_ERROR],
  INVALID_START_AT: ['time', START_ERROR],
  INVALID_DURATION: ['duration', DURATION_ERROR],
  INVALID_VOTE_DEADLINE: ['voteTime', DEADLINE_ERROR],
  INVALID_CAPACITY: ['capacity', CAPACITY_ERROR],
  CAPACITY_BELOW_CONFIRMED: ['capacity', CAPACITY_BELOW_ERROR],
  INVALID_PRACTICE_ROOM: ['roomId', PRACTICE_ROOM_ERROR],
  INVALID_SCHEDULE_MEMO: ['memo', MEMO_ERROR],
};

/** 버튼 위에 보여 줄 문구가 정해진 거절 */
const ACTION_MESSAGES: Record<string, string> = {
  NOT_TEAM_LEADER: '이 일을 할 권한이 없어요',
  SCHEDULE_ENDED: '끝난 일정은 고칠 수 없어요',
  VOTING_CLOSED: '투표가 마감되어 마감과 정원은 바꿀 수 없어요',
};

export type ScheduleFailure =
  { kind: 'field' } | { kind: 'message'; code: string; message: string } | { kind: 'other'; error: unknown };

/** 칸 아래에 알릴 수 있으면 알리고, 아니면 버튼 위에 보일 것을 돌려준다 */
export function applyScheduleError(
  setError: (name: string, error: { message: string }, options?: { shouldFocus: boolean }) => void,
  error: unknown,
): ScheduleFailure {
  const code = error instanceof ApiError ? error.code : null;
  const field = code ? FIELD_ERRORS[code] : undefined;
  if (field) {
    setError(field[0], { message: field[1] }, { shouldFocus: true });
    return { kind: 'field' };
  }
  const message = code ? ACTION_MESSAGES[code] : undefined;
  if (code && message) return { kind: 'message', code, message };
  return { kind: 'other', error };
}
