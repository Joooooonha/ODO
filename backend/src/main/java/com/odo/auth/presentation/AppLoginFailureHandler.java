package com.odo.auth.presentation;

import java.io.IOException;

import com.odo.common.config.AppClientProperties;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.web.authentication.AuthenticationFailureHandler;
import org.springframework.stereotype.Component;

/**
 * 앱에서 시작한 카카오 로그인의 실패 처리. 웹(LoginFailureHandler)처럼 이유는 로그에만 남긴다.
 */
@Component
@RequiredArgsConstructor
public class AppLoginFailureHandler implements AuthenticationFailureHandler {

	private static final Logger log = LoggerFactory.getLogger(AppLoginFailureHandler.class);

	private final AppClientProperties properties;

	@Override
	public void onAuthenticationFailure(HttpServletRequest request, HttpServletResponse response,
			AuthenticationException exception) throws IOException {
		log.info("앱의 카카오 로그인 실패: {}", exception.getMessage());
		response.sendRedirect(properties.loginFailedUri());
	}

}
