package com.odo.auth.application;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

import com.odo.auth.domain.entity.RefreshToken;
import com.odo.auth.domain.entity.RefreshTokenClient;
import com.odo.auth.domain.repository.RefreshTokenRepository;
import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 웹 갱신 토큰의 발급, rotation, 10초 유예, 도난 탐지, 로그아웃과, 웹과 앱의 만료 행 정리. 앱 토큰은 AppRefreshTokenService가 다룬다.
 * <p>
 * 갱신 토큰은 32바이트 난수이고 저장소에는 SHA-256 해시만 둔다. 로그인 한 번에서 이어지는 토큰은 같은 family를 가진다.
 */
@Service
@RequiredArgsConstructor
public class RefreshTokenService {

	public static final Duration TTL = Duration.ofDays(30);

	/** 같은 토큰이 이 시간 안에 다시 오면 동시 요청으로 보고 도난으로 판단하지 않는다. */
	public static final Duration REUSE_GRACE = Duration.ofSeconds(10);

	private static final Logger log = LoggerFactory.getLogger(RefreshTokenService.class);

	private final RefreshTokenRepository refreshTokenRepository;

	private final AccessTokenIssuer accessTokenIssuer;

	private final Clock clock;

	/** 새 로그인(새 family)의 갱신 토큰을 발급하고 원문을 돌려준다. */
	@Transactional
	public String issueForNewLogin(long accountId) {
		return issueAndSave(accountId, UUID.randomUUID(), clock.instant());
	}

	/**
	 * 갱신. 실패하면 RefreshFailedException.
	 * 유예 기간 안의 재사용이면 newRefreshToken이 null이다.
	 * <p>
	 * 도난을 탐지해 family를 지운 뒤 예외를 던지므로, 그 삭제가 되돌려지지 않게 noRollbackFor를 둔다.
	 */
	@Transactional(noRollbackFor = RefreshFailedException.class)
	public RefreshResult refresh(String rawRefreshToken) {
		if (rawRefreshToken == null || rawRefreshToken.isBlank()) {
			throw new RefreshFailedException("갱신 토큰 없음");
		}
		Instant now = clock.instant();
		String hash = SecretTokens.sha256Hex(rawRefreshToken);

		// 한 요청만 rotation하게 한다
		boolean rotated = refreshTokenRepository.markUsedIfUnused(hash, RefreshTokenClient.WEB, now);
		RefreshToken token = refreshTokenRepository.findByTokenHash(hash, RefreshTokenClient.WEB)
			.orElseThrow(() -> new RefreshFailedException("DB에 없는 갱신 토큰"));
		if (rotated) {
			String newToken = issueAndSave(token.accountId(), token.familyId(), now);
			return new RefreshResult(accessTokenIssuer.issue(token.accountId()), newToken);
		}
		if (!token.expiresAt().isAfter(now)) {
			throw new RefreshFailedException("만료된 갱신 토큰");
		}
		if (!now.isAfter(token.usedAt().plus(REUSE_GRACE))) {
			return new RefreshResult(accessTokenIssuer.issue(token.accountId()), null);
		}
		int deleted = refreshTokenRepository.deleteAllInFamily(token.familyId());
		log.warn("이미 쓴 갱신 토큰이 다시 쓰였다. 도난으로 보고 family를 무효로 한다. account={}, family={}, deleted={}",
				token.accountId(), token.familyId(), deleted);
		throw new RefreshFailedException("이미 쓴 갱신 토큰의 재사용");
	}

	/** 그 토큰이 속한 family를 모두 지운다. 없는 토큰이어도 예외 없이 끝난다. */
	@Transactional
	public void logout(String rawRefreshToken) {
		if (rawRefreshToken == null || rawRefreshToken.isBlank()) {
			return;
		}
		refreshTokenRepository.findByTokenHash(SecretTokens.sha256Hex(rawRefreshToken), RefreshTokenClient.WEB)
			.ifPresent(token -> refreshTokenRepository.deleteAllInFamily(token.familyId()));
	}

	/** 만료된 행을 지우고 지운 수를 돌려준다. 여러 서버가 동시에 실행해도 결과가 같다. */
	@Transactional
	public int deleteExpired() {
		return refreshTokenRepository.deleteAllExpiredBefore(clock.instant());
	}

	private String issueAndSave(long accountId, UUID familyId, Instant now) {
		String token = SecretTokens.generate();
		refreshTokenRepository.saveNewToken(accountId, familyId, SecretTokens.sha256Hex(token), RefreshTokenClient.WEB,
				null, now.plus(TTL), now);
		return token;
	}

	public record RefreshResult(
			String accessToken,
			String newRefreshToken) {

		/** 토큰이 로그에 남지 않게 한다. */
		@Override
		public String toString() {
			return "RefreshResult[rotated=" + (newRefreshToken != null) + "]";
		}

	}

	public static class RefreshFailedException extends RuntimeException {

		public RefreshFailedException(String reason) {
			super(reason);
		}

	}

}
