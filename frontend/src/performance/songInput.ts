import { z } from 'zod';
import { countChars } from '../ui/form/countChars';

// 곡 이름 규칙. 06_Performance_spec.md "곡 이름의 글자 규칙": 숫자, 공백, 특수문자, 다른 나라 글자는 되고 이모지는 안 된다. 1~100자

export const SONG_NAME_ERROR = '이모지 없이 100자까지 써 주세요';

/**
 * 서버(Java)가 거부하는 것과 같다: 그림 문자 이모지, 이모지 표시 선택자(U+FE0F)와 키캡(U+20E3), 피부색 수식자, 국기(지역 표시 문자),
 * 제어 문자, 서식 문자(ZWJ 포함), 줄과 문단 구분. `\p{Emoji}`는 숫자와 #도 걸려 쓰지 않는다.
 */
const FORBIDDEN =
  /[\p{Emoji_Presentation}\p{Emoji_Modifier}\u{FE0F}\u{20E3}\u{1F1E6}-\u{1F1FF}\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;

/** 앞뒤 공백은 폼이 검사 전에 지운다. NFC로 합친 뒤 1~100자(코드 포인트)이고 금지된 글자가 없어야 한다 */
export const songNameSchema = z
  .string()
  .transform((value) => value.normalize('NFC'))
  .refine((value) => {
    const length = countChars(value);
    return length >= 1 && length <= 100 && !FORBIDDEN.test(value);
  }, SONG_NAME_ERROR);

export const songFormSchema = z.object({ name: songNameSchema });
