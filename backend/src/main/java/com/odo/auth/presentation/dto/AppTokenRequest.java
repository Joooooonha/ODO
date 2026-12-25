package com.odo.auth.presentation.dto;

public record AppTokenRequest(
		String code,
		String verifier) {

	/** 코드와 verifier가 로그에 남지 않게 한다. */
	@Override
	public String toString() {
		return "AppTokenRequest";
	}

}
