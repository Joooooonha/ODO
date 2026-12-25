package com.odo.auth.presentation.dto;

public record AppTokenResponse(
		String accessToken,
		long expiresIn,
		String refreshToken,
		boolean newAccount) {

	/** 토큰이 로그에 남지 않게 한다. */
	@Override
	public String toString() {
		return "AppTokenResponse[newAccount=" + newAccount + "]";
	}

}
