function base64url(value: object): string {
  return btoa(JSON.stringify(value)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
}

/** 테스트에서만 만드는 접근 토큰. 서명은 가짜다(서명 확인은 서버의 일이고 프론트는 본문의 sub만 읽는다) */
export function testAccessToken(accountId: number, expiresInSeconds = 1800): string {
  const now = Math.floor(Date.now() / 1000);
  return [
    base64url({ alg: 'HS256', typ: 'JWT' }),
    base64url({ sub: String(accountId), iat: now, exp: now + expiresInSeconds }),
    'test-signature',
  ].join('.');
}
