import { describe, expect, it } from 'vitest';
import { loginHref, sanitizeRedirect } from './redirect';

// 12_Account_spec.md 설계의 "돌아갈 주소 검사"(서버와 같은 규칙), 화면 섹션의 "로그인 화면의 주소 값"

describe('sanitizeRedirect: 돌아갈 주소 검사', () => {
  it.each(['/', '/invite/abc', '/teams/7/videos/12', '/a-b.c_d~e'])('%s는 통과한다', (path) => {
    expect(sanitizeRedirect(path)).toBe(path);
  });

  it.each([
    'https://evil.com',
    '//evil.com',
    '/\\evil.com',
    '/a?b=c',
    '/a#b',
    'javascript:alert(1)',
    '/a:b',
    '/한글',
    `/${'a'.repeat(200)}`,
    '',
    null,
    undefined,
  ])('%s는 /가 된다', (value) => {
    expect(sanitizeRedirect(value)).toBe('/');
  });

  it('200자까지는 통과한다', () => {
    const path = `/${'a'.repeat(199)}`;
    expect(sanitizeRedirect(path)).toBe(path);
  });
});

describe('loginHref: 로그인 화면으로 보내는 주소', () => {
  it('가려던 경로를 next로 넣는다', () => {
    expect(loginHref({ next: '/invite/abc' })).toBe('/login?next=%2Finvite%2Fabc');
  });

  it('가려던 경로가 /이거나 검사를 통과하지 못하면 next를 넣지 않는다', () => {
    expect(loginHref({ next: '/' })).toBe('/login');
    expect(loginHref({ next: '//evil.com' })).toBe('/login');
    expect(loginHref({})).toBe('/login');
  });

  it('쓰던 도중 만료되어 보내면 reason=expired를 더한다', () => {
    expect(loginHref({ reason: 'expired', next: '/teams/7' })).toBe('/login?reason=expired&next=%2Fteams%2F7');
    expect(loginHref({ reason: 'expired' })).toBe('/login?reason=expired');
  });
});
