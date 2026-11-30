// DESIGN.md 0번 "문서에 있는 값만 쓴다"를 기계로 지킨다.
// 색, 글자, 간격, 모서리, 그림자는 src/styles/tokens.css의 변수로만 쓴다.
const COLOR_PROPS = ['/color$/', 'background', 'fill', 'stroke'];
// font 한 줄 쓰기도 검사한다. 빼면 font: 700 20px/1 serif 같은 값이 그대로 들어간다
const TYPE_PROPS = ['font', 'font-size', 'font-weight', 'font-family', 'line-height', 'letter-spacing'];
const SPACE_PROPS = ['/^padding/', '/^margin/', 'gap', 'row-gap', 'column-gap', 'inset', '/^inset-/'];
const SHAPE_PROPS = ['/radius$/', 'box-shadow'];

export default {
  plugins: ['stylelint-declaration-strict-value'],
  rules: {
    'scale-unlimited/declaration-strict-value': [
      [...COLOR_PROPS, ...TYPE_PROPS, ...SPACE_PROPS, ...SHAPE_PROPS],
      {
        expandShorthand: true,
        // 색에는 rgb() 같은 함수를 막는다. 간격에는 calc()로 변수와 safe-area를 더하는 것을 허락한다.
        ignoreFunctions: {
          '/color$/': false,
          background: false,
          fill: false,
          stroke: false,
          'box-shadow': false,
          '': true,
        },
        ignoreValues: ['0', 'auto', 'none', 'inherit', 'initial', 'unset', 'transparent', 'currentColor', 'normal'],
        message: 'DESIGN.md의 변수(var(--…))로 써 주세요: "${property}: ${value}"',
      },
    ],
  },
  overrides: [
    {
      // 변수를 정의하는 곳에만 값을 직접 쓴다
      files: ['src/styles/tokens.css'],
      rules: { 'scale-unlimited/declaration-strict-value': null },
    },
  ],
};
