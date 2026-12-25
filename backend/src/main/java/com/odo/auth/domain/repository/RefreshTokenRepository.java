package com.odo.auth.domain.repository;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

import com.odo.auth.domain.entity.RefreshToken;
import com.odo.auth.domain.entity.RefreshTokenClient;

/**
 * 갱신 토큰 저장소. 토큰은 SHA-256 해시로만 찾는다. 구현은 infrastructure에 둔다.
 */
public interface RefreshTokenRepository {

	/** parentId는 어느 토큰을 받고 발급했는지다. 로그인으로 처음 발급한 토큰과 웹 토큰은 null이다. */
	void saveNewToken(long accountId, UUID familyId, String tokenHash, RefreshTokenClient client, Long parentId,
			Instant expiresAt, Instant createdAt);

	/**
	 * 그 쪽의 토큰이고 아직 쓰지 않았고 만료되지 않았으면 사용 시각을 기록하고 true.
	 * 같은 토큰으로 동시에 불려도 한 호출만 true를 받는다.
	 */
	boolean markUsedIfUnused(String tokenHash, RefreshTokenClient client, Instant now);

	/** 그 쪽의 토큰만 찾는다. 다른 쪽의 토큰은 없는 것으로 본다. */
	Optional<RefreshToken> findByTokenHash(String tokenHash, RefreshTokenClient client);

	/** parentId의 토큰을 받고 발급한 토큰 가운데 가장 나중 것. */
	Optional<RefreshToken> findLatestChild(UUID familyId, long parentId);

	/**
	 * 사용 시각이 읽은 값(readUsedAt)에서 바뀌지 않았을 때만 now로 옮기고 true.
	 * 동시에 불려도 한 호출만 true를 받는다.
	 */
	boolean moveUsedAt(long id, Instant readUsedAt, Instant now);

	/** 아직 쓰지 않은 토큰이면 쓴 것으로 표시하고 true. */
	boolean markUsedIfUnused(long id, Instant now);

	/** 그 family의 행을 모두 지우고 지운 수를 돌려준다. 동시에 갱신 중인 요청이 막 넣은 행도 지운다. */
	int deleteAllInFamily(UUID familyId);

	/** 만료 시각이 now 이전인 행을 지우고 지운 수를 돌려준다. */
	int deleteAllExpiredBefore(Instant now);

}
