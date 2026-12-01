package com.odo.loadtest;

import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import com.jayway.jsonpath.JsonPath;
import com.odo.auth.application.AccessTokenIssuer;
import com.odo.support.DatabaseCleaner;
import com.odo.support.IntegrationTest;
import com.odo.support.MutableClock;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.testcontainers.containers.Container.ExecResult;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.MountableFile;
import tools.jackson.databind.json.JsonMapper;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * 부하 측정용 SQL 스크립트(`loadtest/`)의 검증. 13_LoadTest_spec.md의 "검증 테스트".
 * 테스트 DB 컨테이너 안의 psql로 스크립트를 작은 규모로 돌리고, 앱 API는 MockMvc로 부른다.
 * 매 테스트마다 정리 대상인 모든 테이블에 행이 있는 "실제 데이터"를 먼저 넣는다.
 */
@IntegrationTest
class LoadTestScriptIntegrationTest {

	private static final Path SCRIPTS = Path.of("..", "loadtest");

	private static final String CONTAINER_DIR = "/tmp/loadtest";

	private static final String OUT_DIR = CONTAINER_DIR + "/out";

	private static final JsonMapper JSON = JsonMapper.builder().build();

	/** 작은 규모. 측정 규모의 모양(대학 팀, 고등학교 팀, 큰 팀, 영상이 많은 공연, 알림이 많은 계정)은 그대로 둔다. */
	private static final Map<String, String> SCALE = scale();

	private static final int UNIV_TEAMS = 2;

	private static final int UNIV_TEAM_SIZE = 10;

	private static final int HS_TEAMS = 1;

	private static final int HS_TEAM_SIZE = 15;

	private static final int BIG_TEAMS = 1;

	private static final int BIG_TEAM_SIZE = 30;

	private static final int PERFORMANCES_PER_TEAM = 2;

	private static final int SONGS_PER_PERFORMANCE = 2;

	private static final int VIDEOS_PER_PERFORMANCE = 3;

	private static final int MANY_VIDEO_PERFORMANCES = 1;

	/** 목록 한 페이지(20)를 넘겨 다음 페이지까지 읽게 한다. */
	private static final int MANY_VIDEOS = 25;

	private static final int ROOMS_PER_TEAM = 1;

	private static final int WEEKS = 2;

	private static final int SCHEDULES_PER_WEEK = 2;

	private static final int NOTIFICATIONS_PER_WEEK = 4;

	private static final int MANY_NOTIFICATION_ACCOUNTS = 1;

	private static final int MANY_NOTIFICATIONS = 30;

	private static final int TEAMS = UNIV_TEAMS + HS_TEAMS + BIG_TEAMS;

	private static final int ACCOUNTS = UNIV_TEAMS * UNIV_TEAM_SIZE + HS_TEAMS * HS_TEAM_SIZE
			+ BIG_TEAMS * BIG_TEAM_SIZE;

	private static final int PERFORMANCES = TEAMS * PERFORMANCES_PER_TEAM;

	/** 지난 일정(주 수 × 주당) + 투표가 열린 일정 1개. */
	private static final int SCHEDULES_PER_TEAM = WEEKS * SCHEDULES_PER_WEEK + 1;

	/** 정리 대상인 모든 테이블. 실제 데이터의 행 수를 비교할 때 쓴다. */
	private static final List<String> TABLES = List.of("account", "social_login", "refresh_token", "team",
			"team_member", "join_request", "performance", "performance_member", "song", "practice_video",
			"practice_video_view", "practice_video_thread", "practice_video_comment", "practice_room", "schedule",
			"schedule_participant", "vote_request", "notification", "notification_inbox");

	@Autowired
	MockMvc mockMvc;

	@Autowired
	JdbcTemplate jdbc;

	@Autowired
	MutableClock clock;

	@Autowired
	PostgreSQLContainer postgres;

	@Autowired
	AccessTokenIssuer accessTokenIssuer;

	RealData real;

	Map<String, Long> realCounts;

	private static Map<String, String> scale() {
		Map<String, String> scale = new LinkedHashMap<>();
		scale.put("univ_teams", String.valueOf(UNIV_TEAMS));
		scale.put("univ_team_size", String.valueOf(UNIV_TEAM_SIZE));
		scale.put("hs_teams", String.valueOf(HS_TEAMS));
		scale.put("hs_team_size", String.valueOf(HS_TEAM_SIZE));
		scale.put("big_teams", String.valueOf(BIG_TEAMS));
		scale.put("big_team_size", String.valueOf(BIG_TEAM_SIZE));
		scale.put("performances_per_team", String.valueOf(PERFORMANCES_PER_TEAM));
		scale.put("songs_per_performance", String.valueOf(SONGS_PER_PERFORMANCE));
		scale.put("videos_per_performance", String.valueOf(VIDEOS_PER_PERFORMANCE));
		scale.put("many_video_performances", String.valueOf(MANY_VIDEO_PERFORMANCES));
		scale.put("many_videos", String.valueOf(MANY_VIDEOS));
		scale.put("rooms_per_team", String.valueOf(ROOMS_PER_TEAM));
		scale.put("weeks", String.valueOf(WEEKS));
		scale.put("schedules_per_week", String.valueOf(SCHEDULES_PER_WEEK));
		scale.put("notifications_per_week", String.valueOf(NOTIFICATIONS_PER_WEEK));
		scale.put("many_notification_accounts", String.valueOf(MANY_NOTIFICATION_ACCOUNTS));
		scale.put("many_notifications", String.valueOf(MANY_NOTIFICATIONS));
		return scale;
	}

	@BeforeEach
	void setUp() throws Exception {
		clock.reset();
		DatabaseCleaner.clean(jdbc);
		jdbc.execute("DROP SCHEMA IF EXISTS loadtest CASCADE");
		real = RealData.insert(jdbc, clock.instant());
		realCounts = counts();
		postgres.execInContainer("rm", "-rf", CONTAINER_DIR);
		postgres.execInContainer("mkdir", "-p", OUT_DIR);
	}

	@AfterEach
	void tearDown() {
		jdbc.execute("DROP SCHEMA IF EXISTS loadtest CASCADE");
	}

	@Nested
	@DisplayName("seed.sql")
	class Seed {

		@Test
		@DisplayName("변수에서 계산한 규모대로 넣고, 계정과 팀을 표시 테이블에 적는다")
		void insertsConfiguredScale() throws Exception {
			assertSucceeded(seed());

			assertThat(count("SELECT count(*) FROM loadtest.account")).isEqualTo(ACCOUNTS);
			assertThat(count("SELECT count(*) FROM loadtest.team")).isEqualTo(TEAMS);
			assertThat(count("SELECT count(*) FROM account WHERE id IN (SELECT id FROM loadtest.account)"))
				.isEqualTo(ACCOUNTS);
			assertThat(count("SELECT count(*) FROM team WHERE id IN (SELECT id FROM loadtest.team)")).isEqualTo(TEAMS);
			assertThat(count("SELECT count(*) FROM team_member WHERE team_id IN (SELECT id FROM loadtest.team)"))
				.isEqualTo(ACCOUNTS);
			assertThat(count("SELECT count(*) FROM performance WHERE team_id IN (SELECT id FROM loadtest.team)"))
				.isEqualTo(PERFORMANCES);
			assertThat(count("""
					SELECT count(*) FROM performance_member WHERE team_id IN (SELECT id FROM loadtest.team)"""))
				.isEqualTo((long) ACCOUNTS * PERFORMANCES_PER_TEAM);
			assertThat(count("""
					SELECT count(*) FROM song s JOIN performance p ON p.id = s.performance_id
					WHERE p.team_id IN (SELECT id FROM loadtest.team)"""))
				.isEqualTo((long) PERFORMANCES * SONGS_PER_PERFORMANCE);
			assertThat(count("""
					SELECT count(*) FROM practice_video v JOIN performance p ON p.id = v.performance_id
					WHERE p.team_id IN (SELECT id FROM loadtest.team)"""))
				.isEqualTo((long) (PERFORMANCES - MANY_VIDEO_PERFORMANCES) * VIDEOS_PER_PERFORMANCE
						+ (long) MANY_VIDEO_PERFORMANCES * MANY_VIDEOS);
			assertThat(count("SELECT count(*) FROM practice_room WHERE team_id IN (SELECT id FROM loadtest.team)"))
				.isEqualTo((long) TEAMS * ROOMS_PER_TEAM);
			assertThat(count("SELECT count(*) FROM schedule WHERE team_id IN (SELECT id FROM loadtest.team)"))
				.isEqualTo((long) TEAMS * SCHEDULES_PER_TEAM);
			assertThat(count("""
					SELECT count(*) FROM schedule_participant sp JOIN schedule s ON s.id = sp.schedule_id
					WHERE s.team_id IN (SELECT id FROM loadtest.team)"""))
				.isEqualTo((long) SCHEDULES_PER_TEAM * ACCOUNTS);
			assertThat(count("""
					SELECT count(*) FROM notification_inbox WHERE account_id IN (SELECT id FROM loadtest.account)"""))
				.isEqualTo(ACCOUNTS);
			assertThat(count("""
					SELECT count(*) FROM notification WHERE recipient_account_id IN (SELECT id FROM loadtest.account)"""))
				.isEqualTo((long) (ACCOUNTS - MANY_NOTIFICATION_ACCOUNTS) * NOTIFICATIONS_PER_WEEK
						+ (long) MANY_NOTIFICATION_ACCOUNTS * MANY_NOTIFICATIONS);
			assertThat(count("""
					SELECT count(*) FROM practice_video_view vw JOIN practice_video v ON v.id = vw.video_id
					JOIN performance p ON p.id = v.performance_id WHERE p.team_id IN (SELECT id FROM loadtest.team)"""))
				.isPositive();
			assertThat(count("""
					SELECT count(*) FROM practice_video_comment c JOIN practice_video v ON v.id = c.video_id
					JOIN performance p ON p.id = v.performance_id WHERE p.team_id IN (SELECT id FROM loadtest.team)"""))
				.isPositive();
			assertThat(count("SELECT count(*) FROM vote_request WHERE account_id IN (SELECT id FROM loadtest.account)"))
				.isPositive();
			assertThat(realRowCounts()).isEqualTo(realCounts);
		}

		@Test
		@DisplayName("넣은 데이터가 불변 조건을 지킨다")
		void keepsInvariants() throws Exception {
			assertSucceeded(seed());

			Map<String, String> violations = new LinkedHashMap<>();
			violations.put("팀마다 팀장 한 명", """
					SELECT count(*) FROM loadtest.team t
					WHERE (SELECT count(*) FROM team_member m WHERE m.team_id = t.id AND m.role = 'LEADER') <> 1""");
			violations.put("팀장은 모든 공연 명단에", """
					SELECT count(*) FROM performance p JOIN team_member m ON m.team_id = p.team_id AND m.role = 'LEADER'
					WHERE p.team_id IN (SELECT id FROM loadtest.team) AND NOT EXISTS (
					  SELECT 1 FROM performance_member pm WHERE pm.performance_id = p.id AND pm.account_id = m.account_id)""");
			violations.put("명단은 팀원 전부", """
					SELECT count(*) FROM performance p WHERE p.team_id IN (SELECT id FROM loadtest.team)
					AND (SELECT count(*) FROM performance_member pm WHERE pm.performance_id = p.id)
					 <> (SELECT count(*) FROM team_member m WHERE m.team_id = p.team_id)""");
			violations.put("공연마다 디렉터", """
					SELECT count(*) FROM performance p WHERE p.team_id IN (SELECT id FROM loadtest.team)
					AND NOT EXISTS (SELECT 1 FROM performance_member pm WHERE pm.performance_id = p.id AND pm.role = 'DIRECTOR')""");
			violations.put("곡의 담당은 그 공연의 디렉터", """
					SELECT count(*) FROM song s JOIN performance p ON p.id = s.performance_id
					WHERE p.team_id IN (SELECT id FROM loadtest.team) AND NOT EXISTS (
					  SELECT 1 FROM performance_member pm WHERE pm.performance_id = s.performance_id
					  AND pm.account_id = s.director_account_id AND pm.role = 'DIRECTOR')""");
			violations.put("영상은 곡의 담당 디렉터가 그 공연에 올림", """
					SELECT count(*) FROM practice_video v JOIN song s ON s.id = v.song_id
					JOIN performance p ON p.id = v.performance_id WHERE p.team_id IN (SELECT id FROM loadtest.team)
					AND (s.performance_id <> v.performance_id OR s.director_account_id <> v.uploader_account_id)""");
			violations.put("미리 넣은 영상은 READY이고 키에 ID가 들어감", """
					SELECT count(*) FROM practice_video v JOIN performance p ON p.id = v.performance_id
					WHERE p.team_id IN (SELECT id FROM loadtest.team)
					AND (v.status <> 'READY' OR v.ready_at IS NULL OR v.object_key NOT LIKE 'practice-videos/' || v.id || '/%')""");
			violations.put("시청 기록은 명단에 있는 사람만", """
					SELECT count(*) FROM practice_video_view vw JOIN practice_video v ON v.id = vw.video_id
					JOIN performance p ON p.id = v.performance_id WHERE p.team_id IN (SELECT id FROM loadtest.team)
					AND NOT EXISTS (SELECT 1 FROM performance_member pm
					  WHERE pm.performance_id = v.performance_id AND pm.account_id = vw.account_id)""");
			violations.put("스레드는 명단에 있는 사람만", """
					SELECT count(*) FROM practice_video_thread t JOIN practice_video v ON v.id = t.video_id
					JOIN performance p ON p.id = v.performance_id WHERE p.team_id IN (SELECT id FROM loadtest.team)
					AND NOT EXISTS (SELECT 1 FROM performance_member pm
					  WHERE pm.performance_id = v.performance_id AND pm.account_id = t.created_by_account_id)""");
			violations.put("코멘트는 명단에 있는 사람만", """
					SELECT count(*) FROM practice_video_comment c JOIN practice_video v ON v.id = c.video_id
					JOIN performance p ON p.id = v.performance_id WHERE p.team_id IN (SELECT id FROM loadtest.team)
					AND NOT EXISTS (SELECT 1 FROM performance_member pm
					  WHERE pm.performance_id = v.performance_id AND pm.account_id = c.author_account_id)""");
			violations.put("일정 참여자는 팀원 전부", """
					SELECT count(*) FROM schedule s WHERE s.team_id IN (SELECT id FROM loadtest.team)
					AND ((SELECT count(*) FROM schedule_participant sp WHERE sp.schedule_id = s.id)
					  <> (SELECT count(*) FROM team_member m WHERE m.team_id = s.team_id)
					 OR EXISTS (SELECT 1 FROM schedule_participant sp WHERE sp.schedule_id = s.id AND NOT EXISTS (
					  SELECT 1 FROM team_member m WHERE m.team_id = s.team_id AND m.account_id = sp.account_id)))""");
			violations.put("투표 없는 일정의 참여자는 필수", """
					SELECT count(*) FROM schedule_participant sp JOIN schedule s ON s.id = sp.schedule_id
					WHERE s.team_id IN (SELECT id FROM loadtest.team) AND NOT s.voting_enabled AND sp.status <> 'REQUIRED'""");
			violations.put("투표 요청은 처리가 끝났고 선택 참여자의 투표와 같음", """
					SELECT count(*) FROM vote_request vr WHERE vr.account_id IN (SELECT id FROM loadtest.account)
					AND (vr.status = 'PENDING' OR NOT EXISTS (SELECT 1 FROM schedule_participant sp
					  WHERE sp.schedule_id = vr.schedule_id AND sp.account_id = vr.account_id
					  AND sp.status = 'OPTIONAL' AND sp.vote = vr.choice))""");
			violations.put("알림을 받는 사람은 그 팀의 팀원", """
					SELECT count(*) FROM notification n WHERE n.recipient_account_id IN (SELECT id FROM loadtest.account)
					AND NOT EXISTS (SELECT 1 FROM team_member m
					  WHERE m.team_id = n.team_id AND m.account_id = n.recipient_account_id)""");
			violations.put("알림함의 마지막 순번은 알림의 최대 순번", """
					SELECT count(*) FROM loadtest.account a LEFT JOIN notification_inbox i ON i.account_id = a.id
					WHERE i.account_id IS NULL OR i.seen_seq > i.last_seq
					OR i.last_seq <> (SELECT max(n.seq) FROM notification n WHERE n.recipient_account_id = a.id)""");
			violations.put("남은 알림의 순번은 빈칸 없이 이어짐", """
					SELECT count(*) FROM (SELECT recipient_account_id FROM notification
					  WHERE recipient_account_id IN (SELECT id FROM loadtest.account)
					  GROUP BY recipient_account_id HAVING count(*) <> max(seq) - min(seq) + 1) gaps""");
			violations.put("보통 계정은 일주일치만 남고 순번은 주 수만큼 이어짐", """
					SELECT count(*) FROM notification_inbox i
					WHERE i.account_id IN (SELECT id FROM loadtest.account)
					AND (SELECT count(*) FROM notification n WHERE n.recipient_account_id = i.account_id) = %d
					AND i.last_seq <> %d""".formatted(NOTIFICATIONS_PER_WEEK, WEEKS * NOTIFICATIONS_PER_WEEK));
			violations.put("알림 수는 일주일치이거나 알림이 많은 계정의 수", """
					SELECT count(*) FROM loadtest.account a
					WHERE (SELECT count(*) FROM notification n WHERE n.recipient_account_id = a.id) NOT IN (%d, %d)"""
				.formatted(NOTIFICATIONS_PER_WEEK, MANY_NOTIFICATIONS));
			violations.put("알림은 측정 시작 전 일주일 안", """
					SELECT count(*) FROM notification
					WHERE recipient_account_id IN (SELECT id FROM loadtest.account)
					AND (created_at < '%1$s'::timestamptz - interval '7 days' OR created_at >= '%1$s'::timestamptz)"""
				.formatted(clock.instant()));
			violations.put("지난 데이터는 측정 시작 전", """
					SELECT (SELECT count(*) FROM account WHERE id IN (SELECT id FROM loadtest.account) AND created_at >= '%1$s')
					 + (SELECT count(*) FROM team WHERE id IN (SELECT id FROM loadtest.team) AND created_at >= '%1$s')
					 + (SELECT count(*) FROM practice_video v JOIN performance p ON p.id = v.performance_id
					    WHERE p.team_id IN (SELECT id FROM loadtest.team) AND (v.created_at >= '%1$s' OR v.ready_at >= '%1$s'))
					 + (SELECT count(*) FROM practice_video_comment c JOIN practice_video v ON v.id = c.video_id
					    JOIN performance p ON p.id = v.performance_id
					    WHERE p.team_id IN (SELECT id FROM loadtest.team) AND c.created_at >= '%1$s')
					 + (SELECT count(*) FROM schedule WHERE team_id IN (SELECT id FROM loadtest.team) AND created_at >= '%1$s')
					 + (SELECT count(*) FROM vote_request WHERE account_id IN (SELECT id FROM loadtest.account)
					    AND (arrived_at >= '%1$s' OR processed_at >= '%1$s'))""".formatted(clock.instant()));
			violations.put("팀마다 측정 시작 시각에 투표가 열린 일정", """
					SELECT count(*) FROM loadtest.team t WHERE NOT EXISTS (SELECT 1 FROM schedule s
					  WHERE s.team_id = t.id AND s.voting_enabled AND s.vote_deadline > '%1$s' AND s.start_at > '%1$s'
					  AND EXISTS (SELECT 1 FROM schedule_participant sp
					    WHERE sp.schedule_id = s.id AND sp.status = 'OPTIONAL' AND sp.vote IS NULL))"""
				.formatted(clock.instant()));
			violations.put("측정용 계정에 소셜 로그인 없음", """
					SELECT count(*) FROM social_login WHERE account_id IN (SELECT id FROM loadtest.account)""");
			violations.put("계정 이름은 이름 규칙(한글과 영문, 1~20자)", """
					SELECT count(*) FROM account WHERE id IN (SELECT id FROM loadtest.account)
					AND name !~ '^[가-힣A-Za-z]{1,20}$'""");
			violations.put("초대 코드는 22자", """
					SELECT count(*) FROM team WHERE id IN (SELECT id FROM loadtest.team)
					AND char_length(rtrim(invite_code)) <> 22""");
			violations.put("영상이 많은 공연의 수", """
					SELECT abs(%d - count(*)) FROM performance p WHERE p.team_id IN (SELECT id FROM loadtest.team)
					AND (SELECT count(*) FROM practice_video v WHERE v.performance_id = p.id) = %d"""
				.formatted(MANY_VIDEO_PERFORMANCES, MANY_VIDEOS));
			violations.put("큰 팀의 수", """
					SELECT abs(%d - count(*)) FROM loadtest.team t
					WHERE (SELECT count(*) FROM team_member m WHERE m.team_id = t.id) = %d"""
				.formatted(BIG_TEAMS, BIG_TEAM_SIZE));

			Map<String, Long> found = new LinkedHashMap<>();
			violations.forEach((name, sql) -> found.put(name, count(sql)));
			assertThat(found).allSatisfy((name, count) -> assertThat(count).as(name).isZero());
		}

		@Test
		@DisplayName("두 번째 실행은 실패하고 데이터를 더 넣지 않는다")
		void refusesSecondRun() throws Exception {
			assertSucceeded(seed());
			Map<String, Long> afterFirst = counts();

			ExecResult second = seed();

			assertThat(second.getExitCode()).isNotZero();
			assertThat(counts()).isEqualTo(afterFirst);
		}

	}

	@Nested
	@DisplayName("tokens.sql")
	class Tokens {

		@Test
		@DisplayName("측정용 계정에만 갱신 토큰을 넣고, 파일의 토큰으로 로그인해 API를 쓸 수 있다")
		void issuesTokensThatLogIn() throws Exception {
			assertSucceeded(seed());
			Instant expiresAt = clock.instant().plus(Duration.ofDays(1));

			assertSucceeded(tokens(expiresAt));

			assertThat(count("""
					SELECT count(*) FROM refresh_token WHERE account_id NOT IN (SELECT id FROM loadtest.account)"""))
				.isEqualTo(realCounts.get("refresh_token"));
			assertThat(count("""
					SELECT count(*) FROM loadtest.account a
					WHERE (SELECT count(*) FROM refresh_token r WHERE r.account_id = a.id AND r.used_at IS NULL
					  AND r.expires_at = '%s') <> 1""".formatted(expiresAt)))
				.isZero();

			List<AccountRow> accounts = accountsCsv();
			assertThat(accounts).hasSize(ACCOUNTS);
			assertThat(accounts).allSatisfy(row -> assertThat(count(
					"SELECT count(*) FROM refresh_token WHERE account_id = ? AND token_hash = ?", row.accountId(),
					sha256(row.refreshToken())))
				.isOne());
			List<TargetRow> targets = targetsCsv();
			assertThat(targets.stream().filter(t -> t.type().equals("PERFORMANCE"))).hasSize(PERFORMANCES);
			assertThat(targets.stream().filter(t -> t.type().equals("SONG")))
				.hasSize(PERFORMANCES * SONGS_PER_PERFORMANCE);
			assertThat(targets.stream().filter(t -> t.type().equals("VIDEO")))
				.hasSize((PERFORMANCES - MANY_VIDEO_PERFORMANCES) * VIDEOS_PER_PERFORMANCE
						+ MANY_VIDEO_PERFORMANCES * MANY_VIDEOS);
			assertThat(targets.stream().filter(t -> t.type().equals("OPEN_SCHEDULE"))).hasSize(TEAMS);
			assertThat(targets.stream().filter(t -> t.type().equals("DIRECTOR")).map(TargetRow::performanceId)
				.distinct()).hasSize(PERFORMANCES);

			long performanceId = jdbc.queryForObject("""
					SELECT p.id FROM performance p WHERE p.team_id IN (SELECT id FROM loadtest.team)
					AND (SELECT count(*) FROM practice_video v WHERE v.performance_id = p.id) = ?""", Long.class,
					MANY_VIDEOS);
			long teamId = jdbc.queryForObject("SELECT team_id FROM performance WHERE id = ?", Long.class,
					performanceId);
			AccountRow member = accounts.stream()
				.filter(row -> row.teamId() == teamId && row.teamRole().equals("MEMBER"))
				.findFirst()
				.orElseThrow();
			String bearer = "Bearer " + refresh(member.refreshToken()).accessToken();

			mockMvc.perform(get("/api/teams/{teamId}", teamId).header("Authorization", bearer))
				.andExpect(status().isOk());
			String firstPage = body(mockMvc
				.perform(get("/api/performances/{id}/practice-videos", performanceId).header("Authorization", bearer))
				.andExpect(status().isOk()));
			assertThat(JsonPath.<List<?>>read(firstPage, "$.items")).hasSize(20);
			String cursor = JsonPath.read(firstPage, "$.nextCursor");
			assertThat(cursor).isNotNull();
			String secondPage = body(mockMvc
				.perform(get("/api/performances/{id}/practice-videos", performanceId).queryParam("cursor", cursor)
					.header("Authorization", bearer))
				.andExpect(status().isOk()));
			assertThat(JsonPath.<List<?>>read(secondPage, "$.items")).hasSize(MANY_VIDEOS - 20);
			String notifications = body(
					mockMvc.perform(get("/api/notifications").header("Authorization", bearer)).andExpect(status().isOk()));
			assertThat(JsonPath.<List<?>>read(notifications, "$.items")).isNotEmpty();
			long openSchedule = targets.stream()
				.filter(t -> t.type().equals("OPEN_SCHEDULE") && t.teamId() == teamId)
				.findFirst()
				.orElseThrow()
				.targetId();
			mockMvc
				.perform(post("/api/schedules/{id}/votes", openSchedule).header("Authorization", bearer)
					.contentType(MediaType.APPLICATION_JSON)
					.content(JSON.writeValueAsString(Map.of("choice", "YES"))))
				.andExpect(status().isAccepted());
		}

		@Test
		@DisplayName("다시 돌리면 측정용 계정의 이전 토큰을 지우고 새로 넣는다")
		void reissueReplacesOldTokens() throws Exception {
			assertSucceeded(seed());
			Instant expiresAt = clock.instant().plus(Duration.ofDays(1));
			assertSucceeded(tokens(expiresAt));
			String oldToken = accountsCsv().get(0).refreshToken();

			assertSucceeded(tokens(expiresAt));

			AccountRow renewed = accountsCsv().get(0);
			assertThat(renewed.refreshToken()).isNotEqualTo(oldToken);
			mockMvc.perform(post("/api/auth/refresh").cookie(new Cookie("ODO_RT", oldToken)))
				.andExpect(status().isUnauthorized());
			refresh(renewed.refreshToken());
			assertThat(count("""
					SELECT count(*) FROM refresh_token WHERE account_id NOT IN (SELECT id FROM loadtest.account)"""))
				.isEqualTo(realCounts.get("refresh_token"));
		}

	}

	@Nested
	@DisplayName("cleanup_prepare.sql")
	class CleanupPrepare {

		@Test
		@DisplayName("측정 중에 만든 영상의 키만 R2 키 목록에 담고, 투표 요청을 결과 파일로 뽑는다")
		void exportsMeasurementKeysAndVotes() throws Exception {
			assertSucceeded(seed());
			MeasurementActivity activity = measure();

			assertSucceeded(psql("cleanup_prepare.sql", Map.of("out_dir", OUT_DIR)));

			String createdKey = jdbc.queryForObject("SELECT object_key FROM practice_video WHERE id = ?", String.class,
					activity.uploadedVideoId());
			assertThat(lines(readOut("r2_keys.txt"))).containsExactly(createdKey);
			List<String> votes = lines(readOut("vote_requests.csv"));
			assertThat(votes).hasSize(1 + (int) count(
					"SELECT count(*) FROM vote_request WHERE account_id IN (SELECT id FROM loadtest.account)"));
			assertThat(count("SELECT count(*) FROM loadtest.account")).isEqualTo(ACCOUNTS);
		}

	}

	@Nested
	@DisplayName("cleanup.sql")
	class Cleanup {

		@Test
		@DisplayName("측정 중에 생긴 행까지 측정용 데이터를 모두 지우고 실제 데이터는 그대로 둔다")
		void removesMeasurementDataOnly() throws Exception {
			assertSucceeded(seed());
			assertSucceeded(tokens(clock.instant().plus(Duration.ofDays(1))));
			measure();
			List<Long> measurementAccounts = jdbc.queryForList("SELECT id FROM loadtest.account", Long.class);
			assertSucceeded(psql("cleanup_prepare.sql", Map.of("out_dir", OUT_DIR)));

			assertSucceeded(psql("cleanup.sql", Map.of()));

			assertThat(count("SELECT count(*) FROM information_schema.schemata WHERE schema_name = 'loadtest'"))
				.isZero();
			assertThat(counts()).isEqualTo(realCounts);
			String ids = measurementAccounts.stream().map(String::valueOf).reduce((a, b) -> a + "," + b).orElseThrow();
			assertThat(count("SELECT count(*) FROM account WHERE id IN (" + ids + ")")).isZero();
			assertThat(count("SELECT count(*) FROM vote_request WHERE account_id IN (" + ids + ")")).isZero();
			assertThat(count("SELECT count(*) FROM refresh_token WHERE account_id IN (" + ids + ")")).isZero();
			assertThat(count("SELECT count(*) FROM notification_inbox WHERE account_id IN (" + ids + ")")).isZero();
			refresh(RealData.LEADER_REFRESH_TOKEN);
		}

		@Test
		@DisplayName("지운 뒤 임시 인덱스(loadtest_tmp_)가 남지 않는다. 지난 실행이 남긴 것도 지운다")
		void dropsTemporaryIndexes() throws Exception {
			assertSucceeded(seed());
			// 지난 실행이 중간에 멈춰 남긴 임시 인덱스
			jdbc.execute("CREATE INDEX loadtest_tmp_leftover ON account (name)");
			assertSucceeded(psql("cleanup_prepare.sql", Map.of("out_dir", OUT_DIR)));

			assertSucceeded(psql("cleanup.sql", Map.of()));

			assertThat(count("SELECT count(*) FROM pg_indexes WHERE indexname LIKE 'loadtest\\_tmp\\_%'")).isZero();
			assertThat(counts()).isEqualTo(realCounts);
		}

		@Test
		@DisplayName("실제 계정이 측정용 팀의 팀원이면 멈추고 아무것도 지우지 않는다")
		void stopsWhenRealAccountInMeasurementTeam() throws Exception {
			assertSucceeded(seed());
			long measurementTeam = jdbc.queryForObject("SELECT min(id) FROM loadtest.team", Long.class);
			jdbc.update("""
					INSERT INTO team_member (team_id, account_id, role, joined_at, updated_at)
					VALUES (?, ?, 'MEMBER', now(), now())""", measurementTeam, real.member());

			assertStopsWithoutDeleting();
		}

		@Test
		@DisplayName("측정용 계정이 실제 팀의 팀원이면 멈추고 아무것도 지우지 않는다")
		void stopsWhenMeasurementAccountInRealTeam() throws Exception {
			assertSucceeded(seed());
			long measurementAccount = jdbc.queryForObject("SELECT min(id) FROM loadtest.account", Long.class);
			jdbc.update("""
					INSERT INTO team_member (team_id, account_id, role, joined_at, updated_at)
					VALUES (?, ?, 'MEMBER', now(), now())""", real.teamId(), measurementAccount);

			assertStopsWithoutDeleting();
		}

		@Test
		@DisplayName("실제 계정이 측정용 팀에 입장 요청 중이면 멈추고 아무것도 지우지 않는다")
		void stopsWhenRealAccountRequestsMeasurementTeam() throws Exception {
			assertSucceeded(seed());
			long measurementTeam = jdbc.queryForObject("SELECT min(id) FROM loadtest.team", Long.class);
			jdbc.update("""
					INSERT INTO join_request (team_id, account_id, status, requested_at)
					VALUES (?, ?, 'PENDING', now())""", measurementTeam, real.outsider());

			assertStopsWithoutDeleting();
		}

		private void assertStopsWithoutDeleting() throws Exception {
			Map<String, Long> before = counts();

			ExecResult prepare = psql("cleanup_prepare.sql", Map.of("out_dir", OUT_DIR));
			ExecResult cleanup = psql("cleanup.sql", Map.of());

			assertThat(prepare.getExitCode()).isNotZero();
			assertThat(prepare.getStderr()).contains("loadtest mixed");
			assertThat(cleanup.getExitCode()).isNotZero();
			assertThat(cleanup.getStderr()).contains("loadtest mixed");
			assertThat(counts()).isEqualTo(before);
			assertThat(count("SELECT count(*) FROM loadtest.account")).isEqualTo(ACCOUNTS);
		}

	}

	// 측정 흉내

	/** 측정 중에 API로 생기는 행. 영상 업로드 시작, 투표, 스레드, 일정 만들기(알림). */
	record MeasurementActivity(long uploadedVideoId) {
	}

	private MeasurementActivity measure() throws Exception {
		long songId = jdbc.queryForObject("""
				SELECT min(s.id) FROM song s JOIN performance p ON p.id = s.performance_id
				WHERE p.team_id IN (SELECT id FROM loadtest.team)""", Long.class);
		Map<String, Object> song = jdbc.queryForMap("""
				SELECT s.performance_id, s.director_account_id, p.team_id FROM song s
				JOIN performance p ON p.id = s.performance_id WHERE s.id = ?""", songId);
		long performanceId = ((Number) song.get("performance_id")).longValue();
		long director = ((Number) song.get("director_account_id")).longValue();
		long teamId = ((Number) song.get("team_id")).longValue();
		long leader = jdbc.queryForObject("SELECT account_id FROM team_member WHERE team_id = ? AND role = 'LEADER'",
				Long.class, teamId);
		long member = jdbc.queryForObject(
				"SELECT min(account_id) FROM team_member WHERE team_id = ? AND role = 'MEMBER'", Long.class, teamId);

		Map<String, Object> upload = new LinkedHashMap<>();
		upload.put("songId", songId);
		upload.put("title", "측정 업로드");
		upload.put("fileSize", 1024);
		upload.put("contentType", "video/mp4");
		String started = body(send(post("/api/performances/{id}/practice-videos", performanceId), director, upload)
			.andExpect(status().isCreated()));
		long uploadedVideoId = ((Number) JsonPath.read(started, "$.video.id")).longValue();

		long openSchedule = jdbc.queryForObject("""
				SELECT min(id) FROM schedule WHERE team_id = ? AND voting_enabled AND vote_deadline > ?""", Long.class,
				teamId, java.sql.Timestamp.from(clock.instant()));
		send(post("/api/schedules/{id}/votes", openSchedule), member, Map.of("choice", "YES"))
			.andExpect(status().isAccepted());

		long videoId = jdbc.queryForObject(
				"SELECT min(id) FROM practice_video WHERE performance_id = ? AND status = 'READY'", Long.class,
				performanceId);
		send(post("/api/practice-videos/{id}/threads", videoId), member,
				Map.of("positionSeconds", 10, "content", "측정 코멘트"))
			.andExpect(status().isCreated());

		Map<String, Object> schedule = new LinkedHashMap<>();
		schedule.put("title", "측정 일정");
		schedule.put("startAt", OffsetDateTime.ofInstant(clock.instant().plus(Duration.ofDays(2)), ZoneOffset.UTC));
		schedule.put("durationMinutes", 120);
		schedule.put("votingEnabled", false);
		send(post("/api/teams/{teamId}/schedules", teamId), leader, schedule).andExpect(status().isCreated());

		return new MeasurementActivity(uploadedVideoId);
	}

	private ResultActions send(org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder request,
			long accountId, Map<String, ?> body) throws Exception {
		return mockMvc.perform(request.header("Authorization", "Bearer " + accessTokenIssuer.issue(accountId))
			.contentType(MediaType.APPLICATION_JSON)
			.content(JSON.writeValueAsString(body)));
	}

	// 스크립트 실행

	private ExecResult seed() throws Exception {
		Map<String, String> vars = new LinkedHashMap<>(SCALE);
		vars.put("start_at", clock.instant().toString());
		return psql("seed.sql", vars);
	}

	private ExecResult tokens(Instant expiresAt) throws Exception {
		return psql("tokens.sql", Map.of("expires_at", expiresAt.toString(), "out_dir", OUT_DIR));
	}

	/** 컨테이너 안의 psql로 스크립트를 돌린다. 오류가 나면 그 자리에서 멈춘다(ON_ERROR_STOP). */
	private ExecResult psql(String script, Map<String, String> vars) throws Exception {
		// 없는 파일을 넘기면 Testcontainers가 조용히 넘어가고 psql이 0으로 끝나므로 먼저 확인한다
		assertThat(SCRIPTS.resolve(script)).as("스크립트 " + script).isRegularFile();
		postgres.copyFileToContainer(MountableFile.forHostPath(SCRIPTS.resolve(script)), CONTAINER_DIR + "/" + script);
		List<String> command = new ArrayList<>(List.of("psql", "-X", "-q", "-v", "ON_ERROR_STOP=1", "-U",
				postgres.getUsername(), "-d", postgres.getDatabaseName()));
		vars.forEach((name, value) -> {
			command.add("-v");
			command.add(name + "=" + value);
		});
		command.add("-f");
		command.add(CONTAINER_DIR + "/" + script);
		return postgres.execInContainer(command.toArray(String[]::new));
	}

	private static void assertSucceeded(ExecResult result) {
		assertThat(result.getExitCode()).as(result.getStderr()).isZero();
	}

	private String readOut(String file) {
		return postgres.copyFileFromContainer(OUT_DIR + "/" + file,
				in -> new String(in.readAllBytes(), StandardCharsets.UTF_8));
	}

	private static List<String> lines(String text) {
		return text.lines().filter(line -> !line.isBlank()).toList();
	}

	record AccountRow(long accountId, long teamId, String teamRole, String refreshToken) {
	}

	/** performanceId는 공연에 속하지 않는 대상(OPEN_SCHEDULE)이면 null이다. */
	record TargetRow(long teamId, Long performanceId, String type, long targetId) {
	}

	/** accounts.csv: account_id,team_id,team_role,refresh_token (머리 줄 있음). */
	private List<AccountRow> accountsCsv() {
		List<String> lines = lines(readOut("accounts.csv"));
		assertThat(lines.get(0)).isEqualTo("account_id,team_id,team_role,refresh_token");
		return lines.stream().skip(1).map(line -> line.split(",", -1)).map(cols -> new AccountRow(
				Long.parseLong(cols[0]), Long.parseLong(cols[1]), cols[2], cols[3])).toList();
	}

	/** targets.csv: team_id,performance_id,target_type,target_id (머리 줄 있음). */
	private List<TargetRow> targetsCsv() {
		List<String> lines = lines(readOut("targets.csv"));
		assertThat(lines.get(0)).isEqualTo("team_id,performance_id,target_type,target_id");
		return lines.stream().skip(1).map(line -> line.split(",", -1)).map(cols -> new TargetRow(
				Long.parseLong(cols[0]), cols[1].isEmpty() ? null : Long.parseLong(cols[1]), cols[2],
				Long.parseLong(cols[3]))).toList();
	}

	// 확인

	record Refreshed(String accessToken) {
	}

	private Refreshed refresh(String refreshToken) throws Exception {
		String response = body(mockMvc.perform(post("/api/auth/refresh").cookie(new Cookie("ODO_RT", refreshToken)))
			.andExpect(status().isOk()));
		return new Refreshed(JsonPath.read(response, "$.accessToken"));
	}

	private long count(String sql, Object... args) {
		return jdbc.queryForObject(sql, Long.class, args);
	}

	/** 정리 대상인 모든 테이블의 전체 행 수. */
	private Map<String, Long> counts() {
		Map<String, Long> counts = new LinkedHashMap<>();
		TABLES.forEach(table -> counts.put(table, count("SELECT count(*) FROM " + table)));
		return counts;
	}

	/** 측정용 계정과 팀에 속하지 않는 행 수. 넣기 전의 counts()와 같아야 한다. */
	private Map<String, Long> realRowCounts() {
		String accounts = "(SELECT id FROM loadtest.account)";
		String teams = "(SELECT id FROM loadtest.team)";
		Map<String, Long> counts = new LinkedHashMap<>();
		counts.put("account", count("SELECT count(*) FROM account WHERE id NOT IN " + accounts));
		counts.put("social_login", count("SELECT count(*) FROM social_login WHERE account_id NOT IN " + accounts));
		counts.put("refresh_token", count("SELECT count(*) FROM refresh_token WHERE account_id NOT IN " + accounts));
		counts.put("team", count("SELECT count(*) FROM team WHERE id NOT IN " + teams));
		counts.put("team_member", count("SELECT count(*) FROM team_member WHERE team_id NOT IN " + teams));
		counts.put("join_request", count("SELECT count(*) FROM join_request WHERE team_id NOT IN " + teams));
		counts.put("performance", count("SELECT count(*) FROM performance WHERE team_id NOT IN " + teams));
		counts.put("performance_member",
				count("SELECT count(*) FROM performance_member WHERE team_id NOT IN " + teams));
		counts.put("song", count("""
				SELECT count(*) FROM song s JOIN performance p ON p.id = s.performance_id WHERE p.team_id NOT IN """
				+ teams));
		counts.put("practice_video", count("""
				SELECT count(*) FROM practice_video v JOIN performance p ON p.id = v.performance_id
				WHERE p.team_id NOT IN """ + teams));
		counts.put("practice_video_view", count("""
				SELECT count(*) FROM practice_video_view x JOIN practice_video v ON v.id = x.video_id
				JOIN performance p ON p.id = v.performance_id WHERE p.team_id NOT IN """ + teams));
		counts.put("practice_video_thread", count("""
				SELECT count(*) FROM practice_video_thread x JOIN practice_video v ON v.id = x.video_id
				JOIN performance p ON p.id = v.performance_id WHERE p.team_id NOT IN """ + teams));
		counts.put("practice_video_comment", count("""
				SELECT count(*) FROM practice_video_comment x JOIN practice_video v ON v.id = x.video_id
				JOIN performance p ON p.id = v.performance_id WHERE p.team_id NOT IN """ + teams));
		counts.put("practice_room", count("SELECT count(*) FROM practice_room WHERE team_id NOT IN " + teams));
		counts.put("schedule", count("SELECT count(*) FROM schedule WHERE team_id NOT IN " + teams));
		counts.put("schedule_participant", count("""
				SELECT count(*) FROM schedule_participant sp JOIN schedule s ON s.id = sp.schedule_id
				WHERE s.team_id NOT IN """ + teams));
		counts.put("vote_request", count("SELECT count(*) FROM vote_request WHERE account_id NOT IN " + accounts));
		counts.put("notification", count("SELECT count(*) FROM notification WHERE team_id NOT IN " + teams));
		counts.put("notification_inbox",
				count("SELECT count(*) FROM notification_inbox WHERE account_id NOT IN " + accounts));
		return counts;
	}

	static String sha256(String raw) throws Exception {
		return HexFormat.of()
			.formatHex(MessageDigest.getInstance("SHA-256").digest(raw.getBytes(StandardCharsets.UTF_8)));
	}

	private static String body(ResultActions result) throws Exception {
		return result.andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
	}

}
