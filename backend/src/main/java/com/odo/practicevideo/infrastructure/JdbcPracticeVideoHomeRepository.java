package com.odo.practicevideo.infrastructure;

import java.time.OffsetDateTime;
import java.util.List;

import com.odo.practicevideo.domain.repository.PracticeVideoHomeRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

/**
 * PracticeVideoHomeRepository의 JDBC 구현. 여러 테이블을 묶어 필요한 칸만 읽으므로 엔티티 대신 SQL로 쓴다.
 * 내 팀(team_member의 계정 인덱스) → 내 명단 행(idx_performance_member_team_account) → 공연의 영상(idx_practice_video_list)
 * → 내 시청 기록(기본 키) 순서로 읽는다. 명단 인덱스의 앞 칸이 team_id라 팀부터 찾는다. 호출하는 쪽의 트랜잭션 연결에서 돈다.
 */
@Repository
@RequiredArgsConstructor
class JdbcPracticeVideoHomeRepository implements PracticeVideoHomeRepository {

	private final JdbcTemplate jdbc;

	@Override
	public List<UnwatchedVideoRow> findUnwatched(long accountId) {
		return jdbc.query("""
				SELECT pf.team_id, pf.id AS performance_id, pf.name AS performance_name, v.id, v.title,
				       sg.name AS song_name, v.created_at
				FROM team_member tm
				JOIN performance_member pm ON pm.team_id = tm.team_id AND pm.account_id = tm.account_id
				JOIN performance pf ON pf.id = pm.performance_id
				JOIN practice_video v ON v.performance_id = pm.performance_id AND v.status = 'READY'
				JOIN song sg ON sg.id = v.song_id
				WHERE tm.account_id = ?
				  AND v.uploader_account_id <> tm.account_id
				  AND NOT EXISTS (SELECT 1 FROM practice_video_view vw WHERE vw.video_id = v.id AND vw.account_id = tm.account_id)
				ORDER BY v.created_at DESC, v.id DESC
				""", (rs, i) -> new UnwatchedVideoRow(rs.getLong("team_id"), rs.getLong("performance_id"),
				rs.getString("performance_name"), rs.getLong("id"), rs.getString("title"), rs.getString("song_name"),
				rs.getObject("created_at", OffsetDateTime.class).toInstant()), accountId);
	}

}
