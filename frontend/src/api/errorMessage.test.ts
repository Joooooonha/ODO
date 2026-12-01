import { describe, expect, it } from 'vitest';
import { errorMessage } from './errorMessage';
import { ApiError } from './http';

// DESIGN.md 9번 "오류"의 공통 문구 표. 서버의 코드나 영어 메시지를 그대로 보여 주지 않는다

describe('errorMessage: 여러 기능에 공통인 오류 문구', () => {
  it.each([
    [
      new ApiError({ kind: 'http', status: 503, code: 'SERVER_BUSY' }),
      '지금 사용하는 사람이 많아요. 잠시 뒤 다시 시도해 주세요',
    ],
    [
      new ApiError({ kind: 'http', status: 503, code: 'STORAGE_UNAVAILABLE' }),
      '영상 저장소에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요',
    ],
    [new ApiError({ kind: 'http', status: 500, code: null }), '문제가 생겨 처리하지 못했어요. 다시 시도해 주세요'],
    [new ApiError({ kind: 'network', status: null, code: null }), '인터넷 연결을 확인하고 다시 시도해 주세요'],
  ])('%o → %s', (error, message) => {
    expect(errorMessage(error)).toBe(message);
  });

  it('기능마다의 코드처럼 공통 표에 없는 코드는 예상하지 못한 오류 문구로 보여 준다', () => {
    expect(errorMessage(new ApiError({ kind: 'http', status: 404, code: 'TEAM_NOT_FOUND' }))).toBe(
      '문제가 생겨 처리하지 못했어요. 다시 시도해 주세요',
    );
  });

  it('ApiError가 아닌 오류도 예상하지 못한 오류 문구로 보여 주고, 원래 메시지를 드러내지 않는다', () => {
    const message = errorMessage(new TypeError('Cannot read properties of undefined'));
    expect(message).toBe('문제가 생겨 처리하지 못했어요. 다시 시도해 주세요');
  });
});
