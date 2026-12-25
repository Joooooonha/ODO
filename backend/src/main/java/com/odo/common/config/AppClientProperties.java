package com.odo.common.config;

import java.util.List;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * odo.app.* 설정. 모바일 앱의 값이라 환경마다 같다.
 * <p>
 * loginRedirectUri는 로그인 뒤 앱으로 돌아가는 주소다. 요청 값으로 받지 않아야 코드를 다른 주소로 보내게 할 수 없다.
 * allowedOrigins는 앱 화면의 출처(CORS)다.
 */
@ConfigurationProperties("odo.app")
public record AppClientProperties(
		String loginRedirectUri,
		List<String> allowedOrigins) {

	public AppClientProperties {
		if (loginRedirectUri == null || loginRedirectUri.isBlank()) {
			throw new IllegalStateException("odo.app.login-redirect-uri가 없다");
		}
		if (allowedOrigins == null || allowedOrigins.isEmpty()
				|| allowedOrigins.stream().anyMatch(origin -> origin == null || origin.isBlank())) {
			throw new IllegalStateException("odo.app.allowed-origins가 없다");
		}
		allowedOrigins = List.copyOf(allowedOrigins);
	}

	/** 일회용 코드는 base64url이라 인코딩하지 않아도 된다. */
	public String loginSucceededUri(String code) {
		return loginRedirectUri + "?code=" + code;
	}

	public String loginFailedUri() {
		return loginRedirectUri + "?error=login_failed";
	}

}
