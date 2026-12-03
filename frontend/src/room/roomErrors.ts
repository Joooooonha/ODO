import { ApiError } from '../api/http';
import { RENTAL_FEE_ERROR, ROOM_MEMO_ERROR, ROOM_TEXT_ERROR } from './roomInput';

// 서버가 연습실 입력을 거절했을 때 어느 칸 아래에 어떤 문구를 보일지. 03_Schedule_spec.md "상태별 화면"

const FIELD_ERRORS: Record<string, [string, string]> = {
  INVALID_PRACTICE_ROOM_NAME: ['name', ROOM_TEXT_ERROR],
  INVALID_PRACTICE_ROOM_ADDRESS: ['address', ROOM_TEXT_ERROR],
  INVALID_PRACTICE_ROOM_PASSWORD: ['password', ROOM_TEXT_ERROR],
  INVALID_RENTAL_FEE: ['rentalFee', RENTAL_FEE_ERROR],
  INVALID_PRACTICE_ROOM_MEMO: ['memo', ROOM_MEMO_ERROR],
};

export type RoomFailure = { kind: 'field' } | { kind: 'message'; message: string } | { kind: 'other'; error: unknown };

/** 서버가 연습실 입력을 거절했을 때: 칸 아래에 알릴 수 있으면 알리고, 아니면 버튼 위에 보일 것을 돌려준다 */
export function applyRoomError(
  setError: (name: string, error: { message: string }, options?: { shouldFocus: boolean }) => void,
  error: unknown,
): RoomFailure {
  const code = error instanceof ApiError ? error.code : null;
  const field = code ? FIELD_ERRORS[code] : undefined;
  if (field) {
    setError(field[0], { message: field[1] }, { shouldFocus: true });
    return { kind: 'field' };
  }
  if (code === 'NOT_TEAM_LEADER') return { kind: 'message', message: '이 일을 할 권한이 없어요' };
  if (code === 'PRACTICE_ROOM_NOT_FOUND') return { kind: 'message', message: '찾을 수 없는 연습실이에요' };
  return { kind: 'other', error };
}
