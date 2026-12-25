package com.odo.auth.infrastructure;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.Optional;

import com.odo.auth.domain.entity.AppLoginCode;
import com.odo.auth.domain.repository.AppLoginCodeRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

/**
 * AppLoginCodeRepository의 JDBC 구현. 지우면서 읽는 SQL 한 문장을 그대로 보이게 하려고 JdbcTemplate을 쓴다.
 */
@Repository
@RequiredArgsConstructor
class JdbcAppLoginCodeRepository implements AppLoginCodeRepository {

	private final JdbcTemplate jdbc;

	@Override
	public void save(String codeHash, AppLoginCode code, Instant createdAt) {
		jdbc.update(
				"INSERT INTO app_login_code (account_id, code_hash, code_challenge, new_account, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?)",
				code.accountId(), codeHash, code.codeChallenge(), code.newAccount(), Timestamp.from(code.expiresAt()),
				Timestamp.from(createdAt));
	}

	/** 동시에 온 다른 DELETE는 행 잠금을 기다린 뒤 지워진 것을 보고 아무 행도 받지 못한다. */
	@Override
	public Optional<AppLoginCode> consume(String codeHash) {
		return jdbc.query(
				"DELETE FROM app_login_code WHERE code_hash = ? RETURNING account_id, code_challenge, new_account, expires_at",
				(rs, rowNum) -> new AppLoginCode(rs.getLong("account_id"), rs.getString("code_challenge"),
						rs.getBoolean("new_account"), rs.getTimestamp("expires_at").toInstant()),
				codeHash)
			.stream()
			.findFirst();
	}

	@Override
	public int deleteAllExpiredBefore(Instant now) {
		return jdbc.update("DELETE FROM app_login_code WHERE expires_at <= ?", Timestamp.from(now));
	}

}
