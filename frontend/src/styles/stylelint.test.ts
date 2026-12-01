import stylelint from 'stylelint';
import { describe, expect, it } from 'vitest';

// DESIGN.md 0번: 문서에 있는 값만 쓴다. 색, 글자 크기, 간격, 모서리, 그림자는 변수로만 쓴다.

async function lint(code: string, codeFilename = 'src/screens/Sample.module.css') {
  const result = await stylelint.lint({ code, codeFilename });
  return result.results[0].warnings.map((w) => w.rule);
}

describe('스타일 값 규칙', () => {
  it.each([
    ['색 코드', '.a { color: #111111; }'],
    ['색 이름', '.a { background: white; }'],
    ['rgb 색', '.a { border-color: rgb(0 0 0); }'],
    ['글자 크기 px', '.a { font-size: 15px; }'],
    ['간격 px', '.a { padding: 16px; }'],
    ['요소 사이 px', '.a { gap: 8px; }'],
    ['모서리 px', '.a { border-radius: 12px; }'],
    ['그림자 직접 값', '.a { box-shadow: 0 2px 8px rgb(0 0 0 / 10%); }'],
    ['글자 굵기 숫자', '.a { font-weight: 700; }'],
  ])('%s는 막는다', async (_, code) => {
    expect(await lint(code)).not.toHaveLength(0);
  });

  it('변수로 쓴 값은 통과한다', async () => {
    const code = `.a {
      color: var(--color-text);
      background: var(--color-bg-subtle);
      font-size: var(--text-body-size);
      font-weight: var(--text-body-weight);
      padding: var(--space-4);
      gap: var(--space-2);
      border-radius: var(--radius-md);
      box-shadow: var(--shadow-overlay);
    }`;
    expect(await lint(code)).toEqual([]);
  });

  it('DESIGN.md에 적힌 선 굵기(1px, 2px)와 0, 100%는 그대로 쓸 수 있다', async () => {
    const code = `.a {
      border-bottom: 1px solid var(--color-border);
      outline: 2px solid var(--color-text);
      margin: 0;
      width: 100%;
    }`;
    expect(await lint(code)).toEqual([]);
  });

  it('font 한 줄 쓰기로 크기나 굵기를 직접 쓰면 막는다', async () => {
    expect(await lint('.a { font: 700 20px/1 serif; }')).not.toHaveLength(0);
  });

  it('font 한 줄 쓰기도 inherit나 변수로 쓰면 통과한다', async () => {
    expect(await lint('.a { font: inherit; }')).toEqual([]);
    const code =
      '.a { font: var(--text-body-weight) var(--text-body-size)/var(--text-body-line-height) var(--font-sans); }';
    expect(await lint(code)).toEqual([]);
  });

  it('변수를 정의하는 tokens.css에는 값을 직접 쓴다', async () => {
    const code = ':root { --color-text: #111111; --space-4: 1rem; --radius-md: 12px; }';
    expect(await lint(code, 'src/styles/tokens.css')).toEqual([]);
  });
});
