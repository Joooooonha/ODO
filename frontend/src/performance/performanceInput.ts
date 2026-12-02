import { z } from 'zod';
import { countChars } from '../ui/form/countChars';

// 공연 이름과 설명의 규칙. 06_Performance_spec.md "공연", "상태별 화면"

export const PERFORMANCE_NAME_ERROR = '한글, 영문, 숫자로 100자까지 써 주세요';
export const PERFORMANCE_DESCRIPTION_ERROR = '100자까지 쓸 수 있어요';

/** 한글, 영문, 숫자, 공백만, 앞뒤 공백을 뺀 뒤 1~100자(앞뒤 공백은 폼이 검사 전에 지운다). 서버처럼 NFC로 합친 뒤 검사한다 */
export const performanceNameSchema = z
  .string()
  .transform((value) => value.normalize('NFC'))
  .pipe(z.string().regex(/^[가-힣a-zA-Z0-9 ]{1,100}$/, PERFORMANCE_NAME_ERROR));

/** 글자 종류는 제한하지 않는다. 100자는 NFC로 합친 뒤 코드 포인트로 센다. 비우면 null */
export const performanceDescriptionSchema = z
  .string()
  .transform((value) => value.normalize('NFC'))
  .refine((value) => countChars(value) <= 100, PERFORMANCE_DESCRIPTION_ERROR)
  .transform((value) => (value === '' ? null : value));
