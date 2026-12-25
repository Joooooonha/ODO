package com.odo.auth.domain.entity;

import java.time.Instant;

/**
 * 저장된 앱 로그인 일회용 코드 한 행. 코드 원문은 저장하지 않으므로 여기에도 없다.
 * newAccount는 가입 직후의 로그인인지다.
 */
public record AppLoginCode(
		long accountId,
		String codeChallenge,
		boolean newAccount,
		Instant expiresAt) {

}
