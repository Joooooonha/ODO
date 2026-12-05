// 로그인과 다시 갱신. InternalDocs/Spec/13_LoadTest_spec.md의 "부하 스크립트 (k6)"의 "갱신 토큰 쿠키".
// 갱신 토큰 쿠키(ODO_RT)는 Secure라 k6가 HTTP로는 돌려보내지 않는다. 그래서 갱신 응답의 Set-Cookie에서 새 토큰을 꺼내
// 다음 갱신의 Cookie 헤더로 직접 보낸다. 쿠키 저장소는 요청마다 새로 만들어 버린다(HTTPS에서 저장소의 옛 쿠키가 함께 붙지 않게).
// 갱신 토큰은 쓸 때마다 바뀌므로, 한 세션(계정)은 한 가상 사용자만 쓴다.

import http from 'k6/http';
import { check } from 'k6';
import { Counter } from 'k6/metrics';
import { baseUrl, config } from './config.js';

const COOKIE_NAME = 'ODO_RT';

const logins = new Counter('odo_logins');

/** 첫 로그인 다음의 갱신. 검증(K3)에서 같은 가상 사용자가 두 번 이상 갱신해도 되는지 본다. */
const relogins = new Counter('odo_relogins');

const loginFailures = new Counter('odo_login_failures');

/** 계정 하나의 로그인 상태. 이 가상 사용자의 메모리에만 있다. */
export function newSession(accountId, refreshToken) {
	return { accountId, refreshToken, accessToken: null, renewAt: 0, loggedInOnce: false };
}

/** 갱신 응답의 Set-Cookie에서 새 갱신 토큰을 꺼낸다. 유예 안의 재사용이면 새 토큰이 없다(null). */
function newRefreshToken(res) {
	const header = res.headers['Set-Cookie'];
	if (!header) return null;
	const match = new RegExp(`${COOKIE_NAME}=([^;,\\s]+)`).exec(header);
	return match ? match[1] : null;
}

/** 갱신 API로 접근 토큰을 받는다. 실패하면 false다. */
export function login(session) {
	const res = http.post(`${baseUrl}/api/auth/refresh`, null, {
		headers: { Cookie: `${COOKIE_NAME}=${session.refreshToken}` },
		jar: new http.CookieJar(),
		tags: { name: '/api/auth/refresh' },
	});
	const ok = check(res, { 'expected status': (r) => r.status === 200 });
	if (!ok) {
		loginFailures.add(1);
		session.accessToken = null;
		return false;
	}
	const body = res.json();
	const rotated = newRefreshToken(res);
	if (rotated) session.refreshToken = rotated;
	session.accessToken = body.accessToken;
	// 다시 갱신하는 때: 만료 1분 전. 검증에서는 refreshEverySeconds로 줄인다
	const before = config.auth?.refreshBeforeExpirySeconds ?? 60;
	const every = config.auth?.refreshEverySeconds;
	const lifetime = every ? every : body.expiresIn - before;
	session.renewAt = Date.now() + lifetime * 1000;
	session.expiresAt = Date.now() + body.expiresIn * 1000;
	logins.add(1);
	if (session.loggedInOnce) relogins.add(1);
	session.loggedInOnce = true;
	return true;
}

/** 접근 토큰이 없거나 갱신할 때가 되었으면 갱신한다. 접근 토큰이 있으면 true다. */
export function ensureLoggedIn(session) {
	if (session.accessToken && Date.now() < session.renewAt) return true;
	return login(session);
}

export function bearer(session) {
	return { Authorization: `Bearer ${session.accessToken}` };
}
