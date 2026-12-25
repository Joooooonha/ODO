package com.odo.auth.infrastructure;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

import com.odo.auth.domain.entity.RefreshToken;
import com.odo.auth.domain.entity.RefreshTokenClient;
import com.odo.auth.domain.repository.RefreshTokenRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

/**
 * RefreshTokenRepository의 JDBC 구현.
 * 사용 기록을 조건부 UPDATE로 하고 family 단위로 지우는 SQL을 그대로 보이게 하려고 JPA 대신 JdbcTemplate을 쓴다.
 */
@Repository
@RequiredArgsConstructor
class JdbcRefreshTokenRepository implements RefreshTokenRepository {

	private static final String SELECT = "SELECT id, account_id, family_id, expires_at, used_at FROM refresh_token ";

	private final JdbcTemplate jdbc;

	@Override
	public void saveNewToken(long accountId, UUID familyId, String tokenHash, RefreshTokenClient client, Long parentId,
			Instant expiresAt, Instant createdAt) {
		jdbc.update(
				"INSERT INTO refresh_token (account_id, family_id, token_hash, client, parent_id, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
				accountId, familyId, tokenHash, client.name(), parentId, Timestamp.from(expiresAt),
				Timestamp.from(createdAt));
	}

	/**
	 * 동시에 온 다른 UPDATE는 행 잠금을 기다린 뒤 used_at이 채워진 것을 보고 0행이 된다.
	 */
	@Override
	public boolean markUsedIfUnused(String tokenHash, RefreshTokenClient client, Instant now) {
		int updated = jdbc.update(
				"UPDATE refresh_token SET used_at = ? WHERE token_hash = ? AND client = ? AND used_at IS NULL AND expires_at > ?",
				Timestamp.from(now), tokenHash, client.name(), Timestamp.from(now));
		return updated == 1;
	}

	@Override
	public Optional<RefreshToken> findByTokenHash(String tokenHash, RefreshTokenClient client) {
		return jdbc.query(SELECT + "WHERE token_hash = ? AND client = ?", JdbcRefreshTokenRepository::map, tokenHash,
				client.name())
			.stream()
			.findFirst();
	}

	/** family_id 조건은 이미 있는 인덱스를 쓰기 위해서다. */
	@Override
	public Optional<RefreshToken> findLatestChild(UUID familyId, long parentId) {
		return jdbc.query(SELECT + "WHERE family_id = ? AND parent_id = ? ORDER BY id DESC LIMIT 1",
				JdbcRefreshTokenRepository::map, familyId, parentId)
			.stream()
			.findFirst();
	}

	/** readUsedAt은 DB에서 읽은 값이어야 한다. timestamptz는 마이크로초까지라 Clock의 값과는 다를 수 있다. */
	@Override
	public boolean moveUsedAt(long id, Instant readUsedAt, Instant now) {
		int updated = jdbc.update("UPDATE refresh_token SET used_at = ? WHERE id = ? AND used_at = ?",
				Timestamp.from(now), id, Timestamp.from(readUsedAt));
		return updated == 1;
	}

	@Override
	public boolean markUsedIfUnused(long id, Instant now) {
		int updated = jdbc.update("UPDATE refresh_token SET used_at = ? WHERE id = ? AND used_at IS NULL",
				Timestamp.from(now), id);
		return updated == 1;
	}

	private static RefreshToken map(ResultSet rs, int rowNum) throws SQLException {
		Timestamp usedAt = rs.getTimestamp("used_at");
		return new RefreshToken(rs.getLong("id"), rs.getLong("account_id"), rs.getObject("family_id", UUID.class),
				rs.getTimestamp("expires_at").toInstant(), usedAt == null ? null : usedAt.toInstant());
	}

	/**
	 * 지울 행이 없을 때까지 반복한다. 갱신 중인 요청이 새 행을 넣고 커밋하기 전이면, DELETE는 그 요청이 잠근 옛 행을 기다렸다가
	 * 지우지만 새 행은 보지 못한다. DELETE는 문장마다 그때까지 커밋된 행을 보므로(READ COMMITTED) 다음 문장이 새 행을 지운다.
	 */
	@Override
	public int deleteAllInFamily(UUID familyId) {
		int total = 0;
		int deleted;
		do {
			deleted = jdbc.update("DELETE FROM refresh_token WHERE family_id = ?", familyId);
			total += deleted;
		}
		while (deleted > 0);
		return total;
	}

	@Override
	public int deleteAllExpiredBefore(Instant now) {
		return jdbc.update("DELETE FROM refresh_token WHERE expires_at <= ?", Timestamp.from(now));
	}

}
