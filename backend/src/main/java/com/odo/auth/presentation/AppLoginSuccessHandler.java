package com.odo.auth.presentation;

import java.io.IOException;

import com.odo.auth.application.AppLoginCodeService;
import com.odo.auth.application.KakaoLoginService.LoginResult;
import com.odo.auth.application.KakaoLoginService;
import com.odo.auth.infrastructure.security.CookieOAuth2AuthorizationRequestRepository;
import com.odo.common.config.AppClientProperties;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.core.Authentication;
import org.springframework.security.oauth2.core.user.OAuth2User;
import org.springframework.security.web.authentication.AuthenticationSuccessHandler;
import org.springframework.stereotype.Component;

/**
 * 앱에서 시작한 카카오 로그인의 성공 처리. 계정을 찾거나 만들고, 일회용 코드를 담아 앱으로 보낸다.
 * <p>
 * 갱신 토큰 쿠키는 발급하지 않는다. 시스템 브라우저에 웹 로그인이 남으면 앱에서 로그아웃해도 브라우저의 로그인이 남는다.
 * 처리 중 오류가 나도 앱으로 돌려보내, 사용자가 브라우저의 오류 화면에 남지 않게 한다.
 */
@Component
@RequiredArgsConstructor
public class AppLoginSuccessHandler implements AuthenticationSuccessHandler {

	private static final Logger log = LoggerFactory.getLogger(AppLoginSuccessHandler.class);

	private final KakaoLoginService kakaoLoginService;

	private final AppLoginCodeService appLoginCodeService;

	private final AppClientProperties properties;

	@Override
	public void onAuthenticationSuccess(HttpServletRequest request, HttpServletResponse response,
			Authentication authentication) throws IOException {
		try {
			String challenge = (String) request
				.getAttribute(CookieOAuth2AuthorizationRequestRepository.APP_CHALLENGE_ATTRIBUTE);
			KakaoProfile profile = KakaoProfile.from((OAuth2User) authentication.getPrincipal());
			LoginResult result = kakaoLoginService.login(profile.userId(), profile.nickname());
			String code = appLoginCodeService.issue(result.accountId(), result.newAccount(), challenge);
			response.sendRedirect(properties.loginSucceededUri(code));
		}
		catch (RuntimeException ex) {
			log.warn("앱의 카카오 로그인 뒤 처리 실패. 앱에 실패를 알린다", ex);
			response.sendRedirect(properties.loginFailedUri());
		}
	}

}
