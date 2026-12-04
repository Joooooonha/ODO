import { HttpResponse } from 'msw';

/** 오류 응답. 형식은 12_Account_spec.md "공통"의 `{ code, message }`다(프론트는 code로 분기하고 message는 개발자용이다) */
export function apiError(code: string, status: number) {
  return HttpResponse.json({ code, message: `테스트용 ${code}` }, { status });
}
