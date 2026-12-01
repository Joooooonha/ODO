import { z } from 'zod';

/**
 * TimeField의 값(HH:mm)을 검사하는 공통 규칙. 시나 분이 비어 있으면 저장하지 않는다.
 */
export const timeValue = z.string().superRefine((value, context) => {
  const [hour = '', minute = ''] = value.split(':');
  if (hour === '') context.addIssue({ code: 'custom', message: '시를 골라 주세요' });
  else if (minute === '') context.addIssue({ code: 'custom', message: '분을 골라 주세요' });
});
