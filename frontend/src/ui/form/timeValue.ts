import { z } from 'zod';

/**
 * TimeField의 값(HH:mm)을 검사하는 공통 규칙. 고르지 않았으면 저장하지 않는다.
 */
export const timeValue = z.string().superRefine((value, context) => {
  const [hour = '', minute = ''] = value.split(':');
  if (hour === '' || minute === '') context.addIssue({ code: 'custom', message: '시각을 골라 주세요' });
});
