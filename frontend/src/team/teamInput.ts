import { z } from 'zod';
import { countChars } from '../ui/form/countChars';

// 팀 만들기와 입장 요청의 입력 규칙. 02_TeamSpace_spec.md "팀 스페이스 만들 때", "기수", 화면 섹션의 "상태별 화면"

export const TEAM_NAME_ERROR = '한글, 영문, 숫자, 띄어쓰기로 30자까지 써 주세요';
export const TEAM_DESCRIPTION_ERROR = '100자까지 쓸 수 있어요';
export const GENERATION_ERROR = '1부터 999까지 숫자로 써 주세요';

/** 앞뒤 공백은 폼이 검사 전에 지운다. 서버처럼 NFC로 합친 뒤 검사한다 */
export const teamNameSchema = z
  .string()
  .transform((value) => value.normalize('NFC'))
  .pipe(z.string().regex(/^[가-힣a-zA-Z0-9 ]{1,30}$/, TEAM_NAME_ERROR));

/** 글자 종류는 제한하지 않는다. 100자는 서버처럼 코드 포인트로 센다. 비우면 null */
export const teamDescriptionSchema = z
  .string()
  .transform((value) => value.normalize('NFC'))
  .refine((value) => countChars(value) <= 100, TEAM_DESCRIPTION_ERROR)
  .transform((value) => (value === '' ? null : value));

/** 입력칸의 글(1~999 또는 빈 칸)을 숫자나 null(기수 없음)로 */
export const generationSchema = z
  .string()
  .regex(/^(|[1-9]\d{0,2})$/, GENERATION_ERROR)
  .transform((value) => (value === '' ? null : Number(value)));
