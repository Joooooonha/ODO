package com.odo.practicevideo.infrastructure;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Optional;

import com.odo.practicevideo.domain.entity.PracticeVideoStatus;
import com.odo.practicevideo.domain.repository.PracticeVideoWriteRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * PracticeVideoWriteRepository의 JDBC 구현. 확인과 쓰기를 WITH로 묶어 DB를 한 번만 다녀온다.
 * 명단 확인은 performance_member의 UNIQUE(performance_id, account_id)로 찾는다.
 */
@Repository
@RequiredArgsConstructor
class JdbcPracticeVideoWriteRepository implements PracticeVideoWriteRepository {

	/** UPDATE의 status 조건은 읽은 뒤 삭제가 커밋된 경우를 다시 거른다. */
	private static final String COUNT_PLAY = """
			WITH target AS (
			  SELECT v.id, v.status, v.uploader_account_id,
			         EXISTS (SELECT 1 FROM performance_member m
			                 WHERE m.performance_id = v.performance_id AND m.account_id = :accountId) AS member
			  FROM practice_video v WHERE v.id = :videoId
			), updated AS (
			  UPDATE practice_video p SET play_count = p.play_count + 1
			  FROM target t WHERE p.id = t.id AND t.member AND p.status = 'READY'
			  RETURNING p.id
			)
			SELECT t.status, t.uploader_account_id, t.member, EXISTS (SELECT 1 FROM updated) AS counted
			FROM target t
			""";

	/**
	 * FOR KEY SHARE는 행 삭제만 기다리게 한다. 읽기와 넣기가 한 문장이라, 넣는 사이에 행이 지워져 FK 위반이 되지 않는다.
	 */
	private static final String RECORD_VIEW = """
			WITH target AS (
			  SELECT id, performance_id, status, uploader_account_id
			  FROM practice_video WHERE id = :videoId FOR KEY SHARE
			), checked AS (
			  SELECT t.*, EXISTS (SELECT 1 FROM performance_member m
			                      WHERE m.performance_id = t.performance_id AND m.account_id = :accountId) AS member
			  FROM target t
			), recorded AS (
			  INSERT INTO practice_video_view (video_id, account_id, viewed_at)
			  SELECT id, :accountId, :now FROM checked
			  WHERE member AND status = 'READY' AND uploader_account_id <> :accountId
			  ON CONFLICT (video_id, account_id) DO NOTHING
			)
			SELECT status, uploader_account_id, member FROM checked
			""";

	private final JdbcClient jdbc;

	@Override
	public Optional<PlayWrite> countPlay(long videoId, long accountId) {
		return jdbc.sql(COUNT_PLAY)
			.param("videoId", videoId)
			.param("accountId", accountId)
			.query((rs, i) -> new PlayWrite(videoCheck(rs), rs.getBoolean("counted")))
			.optional();
	}

	@Override
	public Optional<VideoCheck> recordView(long videoId, long accountId, Instant now) {
		return jdbc.sql(RECORD_VIEW)
			.param("videoId", videoId)
			.param("accountId", accountId)
			.param("now", now.atOffset(ZoneOffset.UTC))
			.query((rs, i) -> videoCheck(rs))
			.optional();
	}

	private static VideoCheck videoCheck(ResultSet rs) throws SQLException {
		return new VideoCheck(PracticeVideoStatus.valueOf(rs.getString("status")), rs.getLong("uploader_account_id"),
				rs.getBoolean("member"));
	}

}
