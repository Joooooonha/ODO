package com.odo.auth.presentation.dto;

/**
 * 앱의 갱신 응답. 10초 안의 동시 갱신이면 refreshToken이 null이고, 앱은 가진 토큰을 그대로 둔다.
 */
public record AppRefreshResponse(
		String accessToken,
		long expiresIn,
		String refreshToken) {

	/** 토큰이 로그에 남지 않게 한다. */
	@Override
	public String toString() {
		return "AppRefreshResponse[rotated=" + (refreshToken != null) + "]";
	}

}
