package com.odo.schedule.infrastructure;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;

import com.odo.schedule.domain.entity.ParticipantStatus;
import com.odo.schedule.domain.entity.Vote;
import com.odo.schedule.domain.repository.ScheduleHomeRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

/**
 * ScheduleHomeRepository의 JDBC 구현. 여러 테이블을 묶어 필요한 칸만 읽으므로 엔티티 대신 SQL로 쓴다.
 * 내 팀(team_member의 계정 인덱스) → 팀의 일정(idx_schedule_team_end) → 내 참여자 행(기본 키) 순서로 읽는다.
 * 연습실은 지운 것도 이름을 보여 준다(일정 목록과 같다). 호출하는 쪽의 트랜잭션 연결에서 돈다.
 */
@Repository
@RequiredArgsConstructor
class JdbcScheduleHomeRepository implements ScheduleHomeRepository {

	private final JdbcTemplate jdbc;

	@Override
	public Optional<NextScheduleRow> findNextSchedule(long accountId, Instant now) {
		List<NextScheduleRow> rows = jdbc.query("""
				SELECT s.team_id, s.id, s.title, s.start_at, s.end_at, r.name AS room_name, p.status, p.vote
				FROM team_member tm
				JOIN schedule s ON s.team_id = tm.team_id AND s.end_at > ?
				JOIN schedule_participant p ON p.schedule_id = s.id AND p.account_id = tm.account_id
				LEFT JOIN practice_room r ON r.id = s.practice_room_id
				WHERE tm.account_id = ?
				  AND (p.status = 'REQUIRED' OR (p.status = 'OPTIONAL' AND p.vote = 'YES'))
				ORDER BY s.start_at, s.id
				LIMIT 1
				""", (rs, i) -> new NextScheduleRow(rs.getLong("team_id"), rs.getLong("id"), rs.getString("title"),
				instant(rs, "start_at"), instant(rs, "end_at"), rs.getString("room_name"),
				ParticipantStatus.valueOf(rs.getString("status")), vote(rs.getString("vote"))),
				Timestamp.from(now), accountId);
		return rows.stream().findFirst();
	}

	/**
	 * 마감은 시작보다 늦을 수 없어(마감 <= 시작 < 끝) 마감 전인 일정은 언제나 끝나지 않은 일정이다. 그래서 end_at > now는
	 * 결과를 바꾸지 않고, idx_schedule_team_end의 둘째 칸으로 범위를 좁혀 팀의 지난 일정을 읽지 않게 한다(PR #47 리뷰).
	 */
	@Override
	public List<PendingVoteRow> findPendingVotes(long accountId, Instant now) {
		Timestamp at = Timestamp.from(now);
		return jdbc.query("""
				SELECT s.team_id, s.id, s.title, s.vote_deadline
				FROM team_member tm
				JOIN schedule s ON s.team_id = tm.team_id AND s.end_at > ?
				               AND s.voting_enabled AND s.vote_deadline > ?
				JOIN schedule_participant p ON p.schedule_id = s.id AND p.account_id = tm.account_id
				WHERE tm.account_id = ?
				  AND p.status = 'OPTIONAL' AND p.vote IS NULL
				ORDER BY s.vote_deadline, s.id
				""", (rs, i) -> new PendingVoteRow(rs.getLong("team_id"), rs.getLong("id"), rs.getString("title"),
				instant(rs, "vote_deadline")), at, at, accountId);
	}

	private static Instant instant(ResultSet rs, String column) throws SQLException {
		return rs.getObject(column, OffsetDateTime.class).toInstant();
	}

	private static Vote vote(String value) {
		return value == null ? null : Vote.valueOf(value);
	}

}
