import { describe, expect, it } from 'vitest';
import { nameSchema } from './name';

// 12_Account_spec.md "이름 규칙", 화면 섹션의 "이름 확인": NFC 정규화 뒤 ^[가-힣a-zA-Z]{1,20}$

const MESSAGE = '한글과 영문만 20자까지 쓸 수 있어요';

describe('이름 규칙', () => {
  it.each(['박준하', 'Jun', 'a', '가'.repeat(20), 'JunHa박'])('%s는 통과한다', (name) => {
    expect(nameSchema.parse(name)).toBe(name);
  });

  it.each(['', '가'.repeat(21), '박 준하', '준하2', '준하!', '준하😀', 'ㅋㅋ', '하ㅏ', 'ジュン', 'Jun-Ha'])(
    '"%s"는 막고 같은 문구를 보여 준다',
    (name) => {
      const result = nameSchema.safeParse(name);
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.message).toBe(MESSAGE);
    },
  );

  it('자모로 풀어 쓴 글자(NFD)는 NFC로 합쳐 통과시키고, 합친 값을 넘긴다', () => {
    const decomposed = '박준하'.normalize('NFD');
    expect(decomposed).not.toBe('박준하');
    expect(nameSchema.parse(decomposed)).toBe('박준하');
  });
});
