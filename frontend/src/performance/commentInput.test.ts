import { describe, expect, it } from 'vitest';
import { COMMENT_MAX, countVisibleChars, validateComment } from './commentInput';

// 08_PracticeVideo_spec.md "입력 검증과 글자 규칙", "코멘트 시트"의 글자 수.
// 서버와 같은 셈이어야 해서, 백엔드 테스트(UserTextRuleTest, PracticeVideoCommentTest)가 쓰는 예시를 그대로 가져와 같은 개수가 나오는지 확인한다.

describe('countVisibleChars: 보이는 글자 수(UserTextRuleTest의 countGraphemes와 같은 입력, 같은 개수)', () => {
  it.each(['👨‍👩‍👧', '🇰🇷', '👍🏽', '❤️', '1️⃣', '가', 'a'])(
    'ZWJ로 이은 이모지, 국기, 피부색 이모지, 표시 선택자가 붙은 기호, 키캡, 한글, 영문은 각각 1자다: %s',
    (text) => {
      expect(countVisibleChars(text)).toBe(1);
    },
  );

  it('NFC로 합친 한글은 한 글자가 1자다(맥에서 복사한 자모 풀어쓰기 "연습해요"는 4자)', () => {
    const decomposed = '연습해요'.normalize('NFD');
    expect(decomposed.length).toBeGreaterThan(4);
    expect(countVisibleChars(decomposed)).toBe(4);
  });

  it('글자, 공백, 줄바꿈을 모두 센다: "45도 🙆\\n좋아요"는 9자이고 빈 글자는 0자다', () => {
    expect(countVisibleChars('45도 🙆\n좋아요')).toBe(9);
    expect(countVisibleChars('')).toBe(0);
  });

  it('최대는 300이다', () => {
    expect(COMMENT_MAX).toBe(300);
  });
});

describe('validateComment: 규칙에 맞으면 null, 아니면 화면에 보일 문구', () => {
  it.each(['45도로 들어요 🙆', '👨‍👩‍👧 다 같이', 'Korea 🇰🇷', '첫 줄\n둘째 줄', '첫 줄\r\n둘째 줄', '#1 (A) ♥️'])(
    '이모지, 국기, 줄바꿈, \\r\\n, 기호를 받는다(PracticeVideoCommentTest "allowed"): %s',
    (text) => {
      expect(validateComment(text, 'comment')).toBeNull();
    },
  );

  it('앞뒤 공백을 뺀 값으로 센다: 앞뒤에 공백이 있어도 300자는 받고, 공백 때문에 301이 되지 않는다', () => {
    expect(validateComment(`  ${'가'.repeat(300)}  `, 'comment')).toBeNull();
    expect(validateComment('  여기 팔 각도가 어떻게 돼요?  ', 'comment')).toBeNull();
  });

  it('보이는 글자로 300자까지 받는다: 한글, 피부색 이모지, 가족 이모지 300개는 받고 301개는 막는다(PracticeVideoCommentTest "length")', () => {
    for (const unit of ['가', '👍🏽', '👨‍👩‍👧']) {
      expect(validateComment(unit.repeat(300), 'comment')).toBeNull();
      expect(validateComment(unit.repeat(301), 'comment')).toBe('300자까지 쓸 수 있어요');
    }
  });

  it('자모로 풀어 쓴 한글도 합쳐서 센다(NFD 300자는 받는다)', () => {
    expect(validateComment('가'.repeat(300).normalize('NFD'), 'comment')).toBeNull();
  });

  it('저장 길이 5,000까지 받는다. 보이는 글자가 300자 안이어도 5,001이면 막는다(PracticeVideoCommentTest "storedLength")', () => {
    // x 뒤에 U+0301을 19개 붙이면 1자, 길이 20이다. 250개면 정확히 5,000이다
    const grapheme = `x${'́'.repeat(19)}`;
    const atLimit = grapheme.repeat(250);
    expect(atLimit).toHaveLength(5_000);
    expect(countVisibleChars(atLimit)).toBe(250);
    expect(validateComment(atLimit, 'comment')).toBeNull();
    expect(validateComment(`${atLimit}́`, 'comment')).toBe('1~300자로 써 주세요');
  });

  it.each([' ', '  \n  ', '\t', ''])(
    '비었거나 공백뿐이면 막는다(코멘트는 "코멘트를 입력해 주세요", 답은 "답을 입력해 주세요"): %j',
    (text) => {
      expect(validateComment(text, 'comment')).toBe('코멘트를 입력해 주세요');
      expect(validateComment(text, 'reply')).toBe('답을 입력해 주세요');
    },
  );

  it.each(['NUL\u0000포함', '중간에\t탭', '중간에\r혼자', '벨\u0007'])(
    'NUL과 줄바꿈이 아닌 제어 문자는 막는다(PracticeVideoCommentTest "controlChar"): %j',
    (text) => {
      expect(validateComment(text, 'comment')).toBe('1~300자로 써 주세요');
    },
  );
});
