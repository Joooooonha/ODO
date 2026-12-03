import { z } from 'zod';
import { isPlainText } from '../schedule/scheduleInput';

// 연습실 입력 규칙. 03_Schedule_spec.md "연습실 등록과 수정", "상태별 화면"

export const ROOM_TEXT_ERROR = '이모지 없이 50자까지 써 주세요';
export const ROOM_MEMO_ERROR = '이모지 없이 300자까지 써 주세요';
export const RENTAL_FEE_ERROR = '0 이상의 숫자로 써 주세요';

const optionalText = (max: number, message: string) =>
  z
    .string()
    .transform((value) => value.normalize('NFC'))
    .refine((value) => isPlainText(value, max), message)
    .transform((value) => (value === '' ? null : value));

export const roomFormSchema = z.object({
  name: z
    .string()
    .transform((value) => value.normalize('NFC'))
    .refine((value) => value !== '' && isPlainText(value, 50), ROOM_TEXT_ERROR),
  address: optionalText(50, ROOM_TEXT_ERROR),
  password: optionalText(50, ROOM_TEXT_ERROR),
  rentalFee: z
    .string()
    .refine((value) => value === '' || (/^\d+$/.test(value) && Number(value) <= 2_147_483_647), RENTAL_FEE_ERROR)
    .transform((value) => (value === '' ? null : Number(value))),
  memo: optionalText(300, ROOM_MEMO_ERROR),
});
