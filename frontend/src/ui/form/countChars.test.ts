import { describe, expect, it } from 'vitest';
import { countChars } from './countChars';

// 글자 수는 서버처럼 NFC로 합친 뒤 유니코드 코드 포인트로 센다(06_Performance_spec.md, 02_TeamSpace_spec.md).
// 맥에서 복사한 한글은 자모로 풀어 써서(NFD) 한 글자가 여러 개로 세지기 때문이다(PR 33 리뷰)

describe('글자 수 세기', () => {
  it.each([
    ['', 0],
    ['정기공연', 4],
    ['Hype Boy', 8],
    ['😀😀', 2], // 이모지는 코드 포인트로 센다
    ['a\nb', 3],
  ])('"%s" → %i', (text, expected) => {
    expect(countChars(text)).toBe(expected);
  });

  it('자모로 풀어 쓴 한글(NFD)도 합친 글자 수로 센다', () => {
    const decomposed = '정기공연'.normalize('NFD');
    expect([...decomposed].length).toBeGreaterThan(4);
    expect(countChars(decomposed)).toBe(4);
  });

  it('합쳐서 센 글자 수는 합치지 않은 글자 수와 같다', () => {
    const text = '박준하 24기 가나다';
    expect(countChars(text.normalize('NFD'))).toBe(countChars(text.normalize('NFC')));
  });
});
