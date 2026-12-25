package com.odo.auth.domain.rule;

import java.util.regex.Pattern;

/**
 * 앱 로그인의 challenge 형식. base64url(SHA-256(verifier))이므로 패딩 없는 43자다.
 */
public final class AppLoginChallengeRule {

	private static final Pattern FORMAT = Pattern.compile("^[A-Za-z0-9_-]{43}$");

	private AppLoginChallengeRule() {
	}

	public static boolean isValid(String challenge) {
		return challenge != null && FORMAT.matcher(challenge).matches();
	}

}
