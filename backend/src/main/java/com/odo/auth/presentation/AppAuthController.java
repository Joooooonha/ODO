package com.odo.auth.presentation;

import com.odo.auth.application.AccessTokenIssuer;
import com.odo.auth.application.AppLoginCodeService.AppLoginFailedException;
import com.odo.auth.application.AppLoginCodeService;
import com.odo.auth.application.AppRefreshTokenService;
import com.odo.auth.application.RefreshTokenService.RefreshFailedException;
import com.odo.auth.application.RefreshTokenService.RefreshResult;
import com.odo.auth.application.dto.AppLoginResult;
import com.odo.auth.presentation.dto.AppRefreshResponse;
import com.odo.auth.presentation.dto.AppRefreshTokenRequest;
import com.odo.auth.presentation.dto.AppTokenRequest;
import com.odo.auth.presentation.dto.AppTokenResponse;
import com.odo.common.error.ErrorResponse;
import com.odo.common.error.InvalidRequestException;
import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * 앱의 코드 교환, 갱신, 로그아웃. 갱신 토큰을 본문으로 주고받고 쿠키를 읽지도 주지도 않는다.
 * 웹용 API와 나눠, 웹에서는 갱신 토큰이 본문에 실리는 일이 없게 한다.
 */
@RestController
@RequestMapping(RefreshTokenCookies.PATH + "/app")
@RequiredArgsConstructor
public class AppAuthController {

	private static final Logger log = LoggerFactory.getLogger(AppAuthController.class);

	private final AppLoginCodeService appLoginCodeService;

	private final AppRefreshTokenService appRefreshTokenService;

	@PostMapping("/token")
	public ResponseEntity<?> token(@RequestBody AppTokenRequest request) {
		if (isBlank(request.code()) || isBlank(request.verifier())) {
			throw new InvalidRequestException();
		}
		AppLoginResult result;
		try {
			result = appLoginCodeService.exchange(request.code(), request.verifier());
		}
		catch (AppLoginFailedException ex) {
			log.info("앱 로그인 실패: {}", ex.getMessage());
			return unauthorized("APP_LOGIN_FAILED");
		}
		return ResponseEntity.ok(new AppTokenResponse(result.accessToken(), AccessTokenIssuer.TTL.toSeconds(),
				result.refreshToken(), result.newAccount()));
	}

	@PostMapping("/refresh")
	public ResponseEntity<?> refresh(@RequestBody AppRefreshTokenRequest request) {
		if (isBlank(request.refreshToken())) {
			throw new InvalidRequestException();
		}
		RefreshResult result;
		try {
			result = appRefreshTokenService.refresh(request.refreshToken());
		}
		catch (RefreshFailedException ex) {
			log.info("앱 갱신 실패: {}", ex.getMessage());
			return unauthorized("REFRESH_FAILED");
		}
		return ResponseEntity.ok(new AppRefreshResponse(result.accessToken(), AccessTokenIssuer.TTL.toSeconds(),
				result.newRefreshToken()));
	}

	/** 토큰이 없어도 결과가 같으므로 성공으로 본다. */
	@PostMapping("/logout")
	public ResponseEntity<Void> logout(@RequestBody(required = false) AppRefreshTokenRequest request) {
		if (request != null && !isBlank(request.refreshToken())) {
			appRefreshTokenService.logout(request.refreshToken());
		}
		return ResponseEntity.noContent().build();
	}

	/** 실패 이유는 로그에만 남기고, 앱에는 하나의 코드로 알린다. */
	private static ResponseEntity<ErrorResponse> unauthorized(String code) {
		return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(new ErrorResponse(code, "다시 로그인해야 한다"));
	}

	private static boolean isBlank(String value) {
		return value == null || value.isBlank();
	}

}
