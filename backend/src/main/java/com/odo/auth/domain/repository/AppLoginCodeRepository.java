package com.odo.auth.domain.repository;

import java.time.Instant;
import java.util.Optional;

import com.odo.auth.domain.entity.AppLoginCode;

/**
 * 앱 로그인 일회용 코드 저장소. 코드는 SHA-256 해시로만 찾는다. 구현은 infrastructure에 둔다.
 */
public interface AppLoginCodeRepository {

	void save(String codeHash, AppLoginCode code, Instant createdAt);

	/**
	 * 코드를 지우면서 읽는다. 같은 코드로 동시에 불려도 한 호출만 값을 받는다.
	 * 만료된 코드도 돌려주므로 만료는 호출한 쪽이 확인한다.
	 */
	Optional<AppLoginCode> consume(String codeHash);

	/** 만료 시각이 now 이전인 행을 지우고 지운 수를 돌려준다. */
	int deleteAllExpiredBefore(Instant now);

}
