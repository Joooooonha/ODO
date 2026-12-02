import { describe, expect, it } from 'vitest';
import { songNameSchema } from './songInput';

// 06_Performance_spec.md "곡 이름의 글자 규칙": 숫자, 공백, 특수문자, 다른 나라 글자는 되고 이모지는 안 된다. 1~100자

const ERROR = '이모지 없이 100자까지 써 주세요';

function messageOf(result: { success: boolean; error?: { issues: { message: string }[] } }) {
  return result.error?.issues[0]?.message;
}

describe('곡 이름', () => {
  it.each([
    'Hype Boy (Remix)',
    '봄날 2',
    'Super Shy #1!',
    '❤', // 이모지 표시(U+FE0F) 없이 쓴 글자로도 보이는 기호는 통과한다
    '♪ 노래 ★',
    'カラオケ',
    '夜に駆ける',
    'a'.repeat(100),
  ])('%s는 통과한다', (name) => {
    expect(songNameSchema.parse(name)).toBe(name);
  });

  it.each([
    ['빈 이름', ''],
    ['101자', 'a'.repeat(101)],
    ['이모지', '곡😀'],
    ['그림 문자', '🎵 노래'],
    ['이모지 표시 선택자(U+FE0F)가 붙은 기호', '♥️'],
    ['키캡(U+20E3)', '1️⃣'],
    ['피부색 수식자', '👍🏽'],
    ['국기', '🇰🇷'],
    ['줄바꿈', 'a\nb'],
    ['탭', 'a\tb'],
    ['이모지를 잇는 결합 문자(ZWJ)', 'a‍b'],
  ])('%s는 막고 같은 문구를 보여 준다', (_, name) => {
    expect(messageOf(songNameSchema.safeParse(name))).toBe(ERROR);
  });

  it('자모로 풀어 쓴 한글은 합쳐서 통과시키고, 합친 글자 수로 센다', () => {
    expect(songNameSchema.parse('봄날'.normalize('NFD'))).toBe('봄날');
    expect(songNameSchema.safeParse('가'.repeat(100).normalize('NFD')).success).toBe(true);
    expect(songNameSchema.safeParse('가'.repeat(101).normalize('NFD')).success).toBe(false);
  });
});
