// 코멘트와 답의 글자 규칙. 08_PracticeVideo_spec.md "입력 검증과 글자 규칙"
// 서버와 같은 셈이다: NFC로 합치고 앞뒤 공백을 뺀 뒤, 보이는 글자(grapheme) 1~300자, 저장 길이 5,000 이하,
// 줄바꿈(\n, \r\n)을 뺀 제어 문자는 쓸 수 없다. 이모지는 쓸 수 있다

export const COMMENT_MAX = 300;
const STORED_MAX = 5_000;

const segmenter = new Intl.Segmenter('ko', { granularity: 'grapheme' });

/** 서버와 같은 정리: \r\n은 \n으로, NFC로 합치고, 앞뒤 공백을 뺀다 */
function normalize(value: string): string {
  return value.replace(/\r\n/g, '\n').normalize('NFC').trim();
}

/** 보이는 글자 수(이모지 조합, 국기, 합쳐 쓰는 한글을 한 글자로) */
export function countVisibleChars(value: string): number {
  return [...segmenter.segment(normalize(value))].length;
}

/** 규칙에 맞으면 null, 아니면 화면에 보일 문구. kind는 비었을 때의 문구를 정한다 */
export function validateComment(value: string, kind: 'comment' | 'reply'): string | null {
  const text = normalize(value);
  if (text === '') return kind === 'comment' ? '코멘트를 입력해 주세요' : '답을 입력해 주세요';
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u0009\u000B-\u001F\u007F-\u009F]/.test(text)) return '1~300자로 써 주세요';
  if (text.length > STORED_MAX) return '1~300자로 써 주세요';
  if (countVisibleChars(text) > COMMENT_MAX) return `${COMMENT_MAX}자까지 쓸 수 있어요`;
  return null;
}
