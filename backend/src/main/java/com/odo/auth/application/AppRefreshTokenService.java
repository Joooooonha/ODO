package com.odo.auth.application;

import java.time.Clock;
import java.time.Instant;
import java.util.UUID;

import com.odo.auth.application.RefreshTokenService.RefreshFailedException;
import com.odo.auth.application.RefreshTokenService.RefreshResult;
import com.odo.auth.domain.entity.RefreshToken;
import com.odo.auth.domain.entity.RefreshTokenClient;
import com.odo.auth.domain.repository.RefreshTokenRepository;
import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 앱 갱신 토큰의 발급, 갱신, 로그아웃. 유효 기간과 10초 유예는 웹(RefreshTokenService)과 같다.
 * <p>
 * 웹과 다른 점은 응답 유실 처리다. 앱은 갱신하는 도중 화면을 끄거나 다른 앱으로 넘어가는 일이 잦아 새 토큰을 받지 못할 수 있다.
 * 그래서 이미 쓴 토큰이 10초 뒤에 다시 와도, 그 토큰으로 발급한 토큰이 안 쓰였으면 다시 발급한다(15_MobileApp_spec.md의 "갱신 응답 유실").
 */
@Service
@RequiredArgsConstructor
public class AppRefreshTokenService {

	private static final Logger log = LoggerFactory.getLogger(AppRefreshTokenService.class);

	private final RefreshTokenRepository refreshTokenRepository;

	private final AccessTokenIssuer accessTokenIssuer;

	private final Clock clock;

	/** 새 로그인(새 family)의 갱신 토큰을 발급하고 원문을 돌려준다. */
	@Transactional
	public String issueForNewLogin(long accountId) {
		return issueAndSave(accountId, UUID.randomUUID(), null, clock.instant());
	}

	/**
	 * 갱신. 실패하면 RefreshFailedException. 유예 기간 안의 재사용이면 newRefreshToken이 null이다.
	 * <p>
	 * 도난을 탐지해 family를 지운 뒤 예외를 던지므로, 그 삭제가 되돌려지지 않게 noRollbackFor를 둔다.
	 */
	@Transactional(noRollbackFor = RefreshFailedException.class)
	public RefreshResult refresh(String rawRefreshToken) {
		Instant now = clock.instant();
		String hash = SecretTokens.sha256Hex(rawRefreshToken);

		// 한 요청만 rotation하게 한다
		boolean rotated = refreshTokenRepository.markUsedIfUnused(hash, RefreshTokenClient.APP, now);
		RefreshToken token = refreshTokenRepository.findByTokenHash(hash, RefreshTokenClient.APP)
			.orElseThrow(() -> new RefreshFailedException("DB에 없는 갱신 토큰"));
		if (rotated) {
			return issueChild(token, now);
		}
		if (!token.expiresAt().isAfter(now)) {
			throw new RefreshFailedException("만료된 갱신 토큰");
		}
		if (!now.isAfter(token.usedAt().plus(RefreshTokenService.REUSE_GRACE))) {
			return accessTokenOnly(token);
		}
		return reissue(token, hash, now);
	}

	/** 그 토큰이 속한 family를 모두 지운다. 없는 토큰이어도 예외 없이 끝난다. */
	@Transactional
	public void logout(String rawRefreshToken) {
		refreshTokenRepository.findByTokenHash(SecretTokens.sha256Hex(rawRefreshToken), RefreshTokenClient.APP)
			.ifPresent(token -> refreshTokenRepository.deleteAllInFamily(token.familyId()));
	}

	/** 10초가 지난 뒤에 다시 온, 이미 쓴 토큰. */
	private RefreshResult reissue(RefreshToken token, String hash, Instant now) {
		// 사용 시각을 먼저 옮겨 한 요청만 다시 발급하게 한다. 뒤이어 온 요청은 10초 유예에 들어간다.
		// 이 순서가 아니면 늦게 온 요청이 막 발급한 토큰을 "안 쓰인 토큰"으로 보고 또 발급해 그 토큰이 무효가 된다.
		if (!refreshTokenRepository.moveUsedAt(token.id(), token.usedAt(), now)) {
			// 옮기지 못한 이유는 둘이다. 다른 요청이 먼저 옮겼거나, 도난으로 보거나 로그아웃해 행을 지웠다. 지워졌으면 거부한다
			return refreshTokenRepository.findByTokenHash(hash, RefreshTokenClient.APP)
				.map(this::accessTokenOnly)
				.orElseThrow(() -> new RefreshFailedException("동시에 온 다른 요청이 무효로 한 갱신 토큰"));
		}
		// 이어받은 토큰을 지우지 않고 쓴 것으로 표시해야, 그 토큰이 나중에 오면 도난으로 알 수 있다.
		// 이어받은 토큰이 없으면 이 토큰은 다시 발급하며 무효로 한 것이다
		boolean childUnused = refreshTokenRepository.findLatestChild(token.familyId(), token.id())
			.map(child -> refreshTokenRepository.markUsedIfUnused(child.id(), now))
			.orElse(false);
		if (childUnused) {
			log.info("갱신 응답이 유실된 것으로 보고 다시 발급한다. account={}, family={}", token.accountId(), token.familyId());
			return issueChild(token, now);
		}
		int deleted = refreshTokenRepository.deleteAllInFamily(token.familyId());
		log.warn("이미 쓴 갱신 토큰이 다시 쓰였다. 도난으로 보고 family를 무효로 한다. account={}, family={}, deleted={}",
				token.accountId(), token.familyId(), deleted);
		throw new RefreshFailedException("이미 쓴 갱신 토큰의 재사용");
	}

	private RefreshResult issueChild(RefreshToken parent, Instant now) {
		String newToken = issueAndSave(parent.accountId(), parent.familyId(), parent.id(), now);
		return new RefreshResult(accessTokenIssuer.issue(parent.accountId()), newToken);
	}

	private RefreshResult accessTokenOnly(RefreshToken token) {
		return new RefreshResult(accessTokenIssuer.issue(token.accountId()), null);
	}

	private String issueAndSave(long accountId, UUID familyId, Long parentId, Instant now) {
		String token = SecretTokens.generate();
		refreshTokenRepository.saveNewToken(accountId, familyId, SecretTokens.sha256Hex(token), RefreshTokenClient.APP,
				parentId, now.plus(RefreshTokenService.TTL), now);
		return token;
	}

}
