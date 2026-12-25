package com.odo.auth.application;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;

import com.odo.auth.application.dto.AppLoginResult;
import com.odo.auth.domain.entity.AppLoginCode;
import com.odo.auth.domain.repository.AppLoginCodeRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 앱 로그인의 일회용 코드. 코드를 토큰으로 바꿀 때 로그인을 시작한 앱만 아는 verifier를 확인한다(PKCE).
 * 다른 앱이 코드를 가로채도 verifier가 없으면 쓸 수 없다.
 */
@Service
@RequiredArgsConstructor
public class AppLoginCodeService {

	public static final Duration TTL = Duration.ofSeconds(60);

	private final AppLoginCodeRepository appLoginCodeRepository;

	private final AppRefreshTokenService appRefreshTokenService;

	private final AccessTokenIssuer accessTokenIssuer;

	private final Clock clock;

	/** 코드를 발급하고 원문을 돌려준다. */
	@Transactional
	public String issue(long accountId, boolean newAccount, String codeChallenge) {
		Instant now = clock.instant();
		String code = SecretTokens.generate();
		appLoginCodeRepository.save(SecretTokens.sha256Hex(code),
				new AppLoginCode(accountId, codeChallenge, newAccount, now.plus(TTL)), now);
		return code;
	}

	/**
	 * 코드를 토큰으로 바꾼다. 실패하면 AppLoginFailedException.
	 * <p>
	 * 확인에 실패한 코드도 버려야 하므로 noRollbackFor를 둔다. 성공할 때는 코드 삭제와 갱신 토큰 생성이 한 트랜잭션이다.
	 */
	@Transactional(noRollbackFor = AppLoginFailedException.class)
	public AppLoginResult exchange(String code, String verifier) {
		AppLoginCode stored = appLoginCodeRepository.consume(SecretTokens.sha256Hex(code))
			.orElseThrow(() -> new AppLoginFailedException("없거나 이미 쓴 코드"));
		if (!clock.instant().isBefore(stored.expiresAt())) {
			throw new AppLoginFailedException("만료된 코드");
		}
		if (!matches(stored.codeChallenge(), verifier)) {
			throw new AppLoginFailedException("verifier 불일치");
		}
		String refreshToken = appRefreshTokenService.issueForNewLogin(stored.accountId());
		return new AppLoginResult(accessTokenIssuer.issue(stored.accountId()), refreshToken, stored.newAccount());
	}

	/** 만료된 코드를 지우고 지운 수를 돌려준다. */
	@Transactional
	public int deleteExpired() {
		return appLoginCodeRepository.deleteAllExpiredBefore(clock.instant());
	}

	private static boolean matches(String challenge, String verifier) {
		byte[] actual = Base64.getUrlEncoder().withoutPadding().encode(SecretTokens.sha256(verifier));
		return MessageDigest.isEqual(challenge.getBytes(StandardCharsets.US_ASCII), actual);
	}

	public static class AppLoginFailedException extends RuntimeException {

		public AppLoginFailedException(String reason) {
			super(reason);
		}

	}

}
