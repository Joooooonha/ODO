package com.odo.auth.presentation;

import java.util.Map;

import org.springframework.security.oauth2.core.user.OAuth2User;

/**
 * 카카오 사용자 정보에서 로그인에 쓰는 값. 웹과 앱의 로그인 성공 처리가 같이 쓴다.
 * nickname은 kakao_account.profile.nickname이고, 닉네임 제공에 동의하지 않았으면 null이다.
 */
record KakaoProfile(
		String userId,
		String nickname) {

	static KakaoProfile from(OAuth2User user) {
		Object id = user.getAttributes().get("id");
		if (id == null) {
			throw new IllegalStateException("카카오 사용자 정보에 id가 없다");
		}
		String nickname = null;
		if (user.getAttributes().get("kakao_account") instanceof Map<?, ?> account
				&& account.get("profile") instanceof Map<?, ?> profile
				&& profile.get("nickname") instanceof String value) {
			nickname = value;
		}
		return new KakaoProfile(String.valueOf(id), nickname);
	}

}
