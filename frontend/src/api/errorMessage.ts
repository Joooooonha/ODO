import { ApiError } from './http';

// DESIGN.md 9번 "오류"의 공통 문구. 기능마다의 오류 코드 문구는 그 기능의 화면에서 먼저 처리하고, 남는 것만 여기로 온다.
// 서버의 코드나 영어 메시지는 화면에 그대로 보여 주지 않는다.

const UNEXPECTED = '문제가 생겨 처리하지 못했어요. 다시 시도해 주세요';

const BY_CODE: Record<string, string> = {
  SERVER_BUSY: '지금 사용하는 사람이 많아요. 잠시 뒤 다시 시도해 주세요',
  STORAGE_UNAVAILABLE: '영상 저장소에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요',
};

export function errorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return UNEXPECTED;
  if (error.kind === 'network') return '인터넷 연결을 확인하고 다시 시도해 주세요';
  return (error.code && BY_CODE[error.code]) || UNEXPECTED;
}
