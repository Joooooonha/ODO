import { z } from 'zod';

// 이름 규칙. 12_Account_spec.md "이름 규칙", 화면 섹션의 "이름 확인": 서버와 같이 NFC로 합친 뒤 검사한다

export const NAME_ERROR = '한글과 영문만 20자까지 쓸 수 있어요';
export const NAME_MAX_LENGTH = 20;

const NAME_PATTERN = /^[가-힣a-zA-Z]{1,20}$/;

export const nameSchema = z
  .string()
  .transform((value) => value.normalize('NFC'))
  .pipe(z.string().regex(NAME_PATTERN, NAME_ERROR));

export const nameFormSchema = z.object({ name: nameSchema });
