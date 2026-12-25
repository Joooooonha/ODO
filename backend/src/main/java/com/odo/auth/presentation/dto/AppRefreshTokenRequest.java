package com.odo.auth.presentation.dto;

/**
 * 앱의 갱신과 로그아웃 요청.
 */
public record AppRefreshTokenRequest(
		String refreshToken) {

	/** 토큰이 로그에 남지 않게 한다. */
	@Override
	public String toString() {
		return "AppRefreshTokenRequest";
	}

}
