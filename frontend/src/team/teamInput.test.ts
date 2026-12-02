import { describe, expect, it } from 'vitest';
import { generationSchema, teamDescriptionSchema, teamNameSchema } from './teamInput';

// 02_TeamSpace_spec.md의 팀 이름, 팀 소개, 기수 규칙과 "상태별 화면"의 문구

const NAME_ERROR = '한글, 영문, 숫자, 띄어쓰기로 30자까지 써 주세요';
const GENERATION_ERROR = '1부터 999까지 숫자로 써 주세요';

function messageOf(result: { success: boolean; error?: { issues: { message: string }[] } }) {
  return result.error?.issues[0]?.message;
}

describe('팀 이름', () => {
  it.each(['블랙홀', 'Black Hole 2기', 'a', '가'.repeat(30)])('%s는 통과한다', (name) => {
    expect(teamNameSchema.parse(name)).toBe(name);
  });

  it.each(['', '가'.repeat(31), '블랙홀!', '팀😀', 'ㅋㅋ', '블랙-홀', '줄\n바꿈'])('"%s"는 막는다', (name) => {
    expect(messageOf(teamNameSchema.safeParse(name))).toBe(NAME_ERROR);
  });

  it('자모로 풀어 쓴 글자는 합쳐서 통과시킨다', () => {
    expect(teamNameSchema.parse('블랙홀'.normalize('NFD'))).toBe('블랙홀');
  });
});

describe('팀 소개', () => {
  it('글자 종류를 제한하지 않는다(이모지, 기호, 줄바꿈)', () => {
    expect(teamDescriptionSchema.parse('매주 화목 🔥\n(힙합)!')).toBe('매주 화목 🔥\n(힙합)!');
  });

  it('100자(코드 포인트)까지 통과하고, 넘으면 "100자까지 쓸 수 있어요"', () => {
    expect(teamDescriptionSchema.safeParse('😀'.repeat(100)).success).toBe(true);
    expect(messageOf(teamDescriptionSchema.safeParse('가'.repeat(101)))).toBe('100자까지 쓸 수 있어요');
  });

  it('비우면 null이다', () => {
    expect(teamDescriptionSchema.parse('')).toBeNull();
  });
});

describe('기수', () => {
  it('비우면 기수 없음(null)이다', () => {
    expect(generationSchema.parse('')).toBeNull();
  });

  it.each([
    ['1', 1],
    ['24', 24],
    ['999', 999],
  ])('%s → %i', (input, expected) => {
    expect(generationSchema.parse(input)).toBe(expected);
  });

  it.each(['0', '1000', '-1', '2.5', '24기', 'abc', '1e2'])('"%s"는 막는다', (input) => {
    expect(messageOf(generationSchema.safeParse(input))).toBe(GENERATION_ERROR);
  });
});
