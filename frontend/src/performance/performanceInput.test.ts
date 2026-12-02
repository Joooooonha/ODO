import { describe, expect, it } from 'vitest';
import { performanceDescriptionSchema, performanceNameSchema } from './performanceInput';

// 06_Performance_spec.md의 공연 이름, 공연 설명 규칙과 "상태별 화면"의 문구

const NAME_ERROR = '한글, 영문, 숫자로 100자까지 써 주세요';

function messageOf(result: { success: boolean; error?: { issues: { message: string }[] } }) {
  return result.error?.issues[0]?.message;
}

describe('공연 이름', () => {
  it.each(['2026 정기공연', 'Showcase 2', 'a', '가'.repeat(100)])('%s는 통과한다', (name) => {
    expect(performanceNameSchema.parse(name)).toBe(name);
  });

  it.each(['', '가'.repeat(101), '공연!', '공연😀', 'ㅋㅋ', '공연-1'])('"%s"는 막는다', (name) => {
    expect(messageOf(performanceNameSchema.safeParse(name))).toBe(NAME_ERROR);
  });

  it('자모로 풀어 쓴 글자는 합쳐서 통과시킨다', () => {
    expect(performanceNameSchema.parse('정기공연'.normalize('NFD'))).toBe('정기공연');
  });
});

describe('공연 설명', () => {
  it('글자 종류를 제한하지 않는다(이모지, 기호, 줄바꿈)', () => {
    expect(performanceDescriptionSchema.parse('12월 20일 🔥\n(학생회관)')).toBe('12월 20일 🔥\n(학생회관)');
  });

  it('100자(코드 포인트)까지 통과하고, 넘으면 "100자까지 쓸 수 있어요"', () => {
    expect(performanceDescriptionSchema.safeParse('😀'.repeat(100)).success).toBe(true);
    expect(messageOf(performanceDescriptionSchema.safeParse('가'.repeat(101)))).toBe('100자까지 쓸 수 있어요');
  });

  it('자모로 풀어 쓴 한글(NFD)은 합친 글자 수로 세고, 합친 값을 넘긴다', () => {
    const decomposed = '가'.repeat(60).normalize('NFD'); // 풀어 쓰면 120자, 합치면 60자
    expect([...decomposed].length).toBe(120);
    expect(performanceDescriptionSchema.parse(decomposed)).toBe('가'.repeat(60));
    expect(messageOf(performanceDescriptionSchema.safeParse('가'.repeat(101).normalize('NFD')))).toBe(
      '100자까지 쓸 수 있어요',
    );
  });

  it('비우면 null이다', () => {
    expect(performanceDescriptionSchema.parse('')).toBeNull();
  });
});
