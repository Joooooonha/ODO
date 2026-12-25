package com.odo.auth.application.dto;

public record AppLoginResult(
		String accessToken,
		String refreshToken,
		boolean newAccount) {

	/** 토큰이 로그에 남지 않게 한다. */
	@Override
	public String toString() {
		return "AppLoginResult[newAccount=" + newAccount + "]";
	}

}
