package com.odo.auth.infrastructure.security;

import java.io.IOException;
import java.nio.charset.StandardCharsets;

import com.odo.auth.domain.rule.AppLoginChallengeRule;
import com.odo.common.error.ErrorResponse;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.web.servlet.util.matcher.PathPatternRequestMatcher;
import org.springframework.security.web.util.matcher.RequestMatcher;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * 앱 로그인을 시작하는 요청의 challenge를 카카오로 보내기 전에 검사한다. 틀리면 400이고 OAuth 상태 쿠키를 발급하지 않는다.
 * challenge 없이 진행하면 코드를 토큰으로 바꿀 때 누가 로그인을 시작했는지 확인할 수 없다.
 * <p>
 * 보안 필터 체인에만 넣으므로 빈으로 등록하지 않는다. 빈이면 Spring Boot가 서블릿 필터로도 등록한다.
 */
class AppLoginStartFilter extends OncePerRequestFilter {

	private static final ErrorResponse INVALID_REQUEST = new ErrorResponse("INVALID_REQUEST", "요청을 읽을 수 없다");

	/** Spring Security가 인가 요청을 만드는 것과 같은 방식으로 경로를 비교한다. 인코딩한 경로로 검사를 피할 수 없게 한다. */
	private final RequestMatcher startPath = PathPatternRequestMatcher.withDefaults()
		.matcher("/oauth2/authorization/kakao");

	@Override
	protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
			throws ServletException, IOException {
		if (startPath.matches(request)
				&& CookieOAuth2AuthorizationRequestRepository.APP_CLIENT
					.equals(request.getParameter(CookieOAuth2AuthorizationRequestRepository.CLIENT_PARAMETER))
				&& !AppLoginChallengeRule.isValid(
						request.getParameter(CookieOAuth2AuthorizationRequestRepository.CHALLENGE_PARAMETER))) {
			response.setStatus(HttpStatus.BAD_REQUEST.value());
			response.setContentType(MediaType.APPLICATION_JSON_VALUE);
			response.setCharacterEncoding(StandardCharsets.UTF_8.name());
			response.getWriter().write(INVALID_REQUEST.toJson());
			return;
		}
		filterChain.doFilter(request, response);
	}

}
