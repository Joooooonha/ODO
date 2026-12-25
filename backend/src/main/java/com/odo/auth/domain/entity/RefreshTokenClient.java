package com.odo.auth.domain.entity;

/**
 * 갱신 토큰을 발급받은 쪽. 자기 쪽 API에서만 받는다.
 * 구분하지 않으면 웹에서 훔친 토큰을 앱용 API로 보내 웹의 도난 탐지를 피할 수 있다.
 */
public enum RefreshTokenClient {

	WEB,

	APP

}
