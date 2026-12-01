// 12_Account_spec.md 설계의 "돌아갈 주소 검사". 서버와 같은 규칙으로, 로그인 뒤 다른 사이트로 보내는 데 악용되는 것을 막는다

const SAFE_PATH = /^\/[A-Za-z0-9\-._~/]*$/;
const MAX_LENGTH = 200;

/** 돌아갈 경로로 써도 되면 그대로, 아니면 '/'를 돌려준다 */
export function sanitizeRedirect(value: unknown): string {
  if (typeof value !== 'string') return '/';
  if (value.length === 0 || value.length > MAX_LENGTH) return '/';
  if (value.startsWith('//') || value.startsWith('/\\')) return '/';
  if (!SAFE_PATH.test(value)) return '/';
  // /..//evil.com처럼 .과 ..을 정리하면 //로 시작하게 되는 값은 라우터와 브라우저가 다른 사이트 주소로 볼 수 있다
  return new URL(value, 'http://odo.invalid').pathname.startsWith('//') ? '/' : value;
}

/** 로그인 화면으로 보내는 주소. 12_Account_spec.md 화면 섹션의 "로그인 화면의 주소 값" */
export function loginHref({ next, reason }: { next?: string; reason?: 'expired' }): string {
  const params = new URLSearchParams();
  if (reason) params.set('reason', reason);
  const safeNext = sanitizeRedirect(next);
  if (safeNext !== '/') params.set('next', safeNext);
  const query = params.toString();
  return query ? `/login?${query}` : '/login';
}
