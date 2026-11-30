package com.odo.loadtest;

import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;

import org.springframework.jdbc.core.JdbcTemplate;

/**
 * 측정 스크립트가 건드리면 안 되는 "실제 데이터". 정리 대상인 모든 테이블에 행을 하나 이상 둔다.
 * 13_LoadTest_spec.md의 "검증 테스트": 지우기 뒤에 이 행들이 그대로인지, 섞였을 때 지우기가 멈추는지 본다.
 * @param leader 실제 팀의 팀장. 갱신 토큰(LEADER_REFRESH_TOKEN)이 있다
 * @param member 실제 팀의 팀원. 공연 명단에 있고 알림을 받았다
 * @param outsider 실제 팀에 입장 요청 중인 계정
 * @param teamId 실제 팀
 */
record RealData(long leader, long member, long outsider, long teamId) {

	/** 실제 팀장의 갱신 토큰 원문. DB에는 SHA-256 해시만 들어간다. */
	static final String LEADER_REFRESH_TOKEN = "real-leader-refresh-token-0123456789abcdef";

	static RealData insert(JdbcTemplate jdbc, Instant now) throws Exception {
		Timestamp at = Timestamp.from(now.minus(Duration.ofDays(1)));
		Timestamp later = Timestamp.from(now.plus(Duration.ofDays(3)));
		long leader = account(jdbc, "실제팀장", at);
		long member = account(jdbc, "실제팀원", at);
		long outsider = account(jdbc, "실제지원자", at);
		for (long account : new long[] { leader, member, outsider }) {
			jdbc.update("""
					INSERT INTO social_login (account_id, provider, provider_user_id, created_at)
					VALUES (?, 'KAKAO', ?, ?)""", account, "real-" + account, at);
		}
		jdbc.update("""
				INSERT INTO refresh_token (account_id, family_id, token_hash, expires_at, used_at, created_at)
				VALUES (?, gen_random_uuid(), ?, ?, NULL, ?)""", leader,
				LoadTestScriptIntegrationTest.sha256(LEADER_REFRESH_TOKEN), Timestamp.from(now.plus(Duration.ofDays(30))),
				at);

		long teamId = jdbc.queryForObject("""
				INSERT INTO team (name, invite_code, created_at, updated_at)
				VALUES ('실제 팀', 'REALTEAMINVITECODE0001', ?, ?) RETURNING id""", Long.class, at, at);
		jdbc.update("""
				INSERT INTO team_member (team_id, account_id, role, generation, joined_at, updated_at)
				VALUES (?, ?, 'LEADER', 24, ?, ?), (?, ?, 'MEMBER', 25, ?, ?)""", teamId, leader, at, at, teamId, member,
				at, at);
		jdbc.update("""
				INSERT INTO join_request (team_id, account_id, generation, status, requested_at)
				VALUES (?, ?, 26, 'PENDING', ?)""", teamId, outsider, at);

		long performanceId = jdbc.queryForObject("""
				INSERT INTO performance (team_id, name, created_at, updated_at)
				VALUES (?, '실제 공연', ?, ?) RETURNING id""", Long.class, teamId, at, at);
		jdbc.update("""
				INSERT INTO performance_member (performance_id, team_id, account_id, role, joined_at, updated_at)
				VALUES (?, ?, ?, 'DIRECTOR', ?, ?), (?, ?, ?, 'MEMBER', ?, ?)""", performanceId, teamId, leader, at, at,
				performanceId, teamId, member, at, at);
		long songId = jdbc.queryForObject("""
				INSERT INTO song (performance_id, director_account_id, name, created_at, updated_at)
				VALUES (?, ?, '실제 곡', ?, ?) RETURNING id""", Long.class, performanceId, leader, at, at);
		long videoId = jdbc.queryForObject("SELECT nextval(pg_get_serial_sequence('practice_video', 'id'))",
				Long.class);
		jdbc.update("""
				INSERT INTO practice_video (id, performance_id, song_id, uploader_account_id, title, status, object_key,
				  content_type, file_size, play_count, upload_deadline, created_at, ready_at, updated_at)
				VALUES (?, ?, ?, ?, '실제 영상', 'READY', ?, 'video/mp4', 1024, 3, ?, ?, ?, ?)""", videoId,
				performanceId, songId, leader, "practice-videos/" + videoId + "/real", at, at, at, at);
		jdbc.update("INSERT INTO practice_video_view (video_id, account_id, viewed_at) VALUES (?, ?, ?)", videoId,
				member, at);
		long threadId = jdbc.queryForObject("""
				INSERT INTO practice_video_thread (video_id, position_seconds, created_by_account_id, created_at)
				VALUES (?, 5, ?, ?) RETURNING id""", Long.class, videoId, member, at);
		jdbc.update("""
				INSERT INTO practice_video_comment (thread_id, video_id, author_account_id, content, created_at)
				VALUES (?, ?, ?, '실제 코멘트', ?)""", threadId, videoId, member, at);

		long roomId = jdbc.queryForObject("""
				INSERT INTO practice_room (team_id, name, created_at, updated_at)
				VALUES (?, '실제 연습실', ?, ?) RETURNING id""", Long.class, teamId, at, at);
		long scheduleId = jdbc.queryForObject("""
				INSERT INTO schedule (team_id, type, title, start_at, duration_minutes, end_at, practice_room_id,
				  voting_enabled, vote_deadline, capacity, created_at, updated_at)
				VALUES (?, 'PRACTICE', '실제 일정', ?, 120, ?, ?, TRUE, ?, 5, ?, ?)
				RETURNING id""", Long.class, teamId, later, Timestamp.from(later.toInstant().plus(Duration.ofMinutes(120))),
				roomId, Timestamp.from(later.toInstant().minus(Duration.ofDays(1))), at, at);
		jdbc.update("""
				INSERT INTO schedule_participant (schedule_id, account_id, status, vote, voted_at, created_at, updated_at)
				VALUES (?, ?, 'REQUIRED', NULL, NULL, ?, ?), (?, ?, 'OPTIONAL', 'YES', ?, ?, ?)""", scheduleId, leader,
				at, at, scheduleId, member, at, at, at);
		jdbc.update("""
				INSERT INTO vote_request (schedule_id, account_id, choice, arrived_at, received_by, status, created_at,
				  processed_at)
				VALUES (?, ?, 'YES', ?, 'real-pod', 'CONFIRMED', ?, ?)""", scheduleId, member, at, at, at);

		jdbc.update("""
				INSERT INTO notification (recipient_account_id, team_id, type, target_type, target_id, payload,
				  created_at, seq, actor_account_id)
				VALUES (?, ?, 'SCHEDULE_CREATED', 'SCHEDULE', ?, '{}', ?, 1, ?)""", member, teamId, scheduleId, at,
				leader);
		jdbc.update("""
				INSERT INTO notification_inbox (account_id, last_seq, seen_seq) VALUES (?, 1, 0), (?, 0, 0)""", member,
				leader);
		return new RealData(leader, member, outsider, teamId);
	}

	private static long account(JdbcTemplate jdbc, String name, Timestamp at) {
		return jdbc.queryForObject("INSERT INTO account (name, created_at, updated_at) VALUES (?, ?, ?) RETURNING id",
				Long.class, name, at, at);
	}

}
