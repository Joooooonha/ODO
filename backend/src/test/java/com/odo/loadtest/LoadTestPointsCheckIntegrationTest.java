package com.odo.loadtest;

import java.nio.file.Path;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import com.odo.support.DatabaseCleaner;
import com.odo.support.IntegrationTest;
import com.odo.support.MutableClock;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.testcontainers.containers.Container.ExecResult;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.MountableFile;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 지점별 측정의 순번 확인 스크립트(`loadtest/points_check.sql`)의 검증. 13_LoadTest_spec.md의 "순번 확인 스크립트"와 테스트 PC1~PC5.
 * 작은 규모로 seed.sql을 넣은 뒤, 측정 구간(since 뒤)에 생긴 알림을 직접 넣어 순번이 이어지는 경우와 어긋나는 경우를 만든다.
 */
@IntegrationTest
class LoadTestPointsCheckIntegrationTest {

	private static final Path SCRIPTS = Path.of("..", "loadtest");

	private static final String CONTAINER_DIR = "/tmp/loadtest-points";

	@Autowired
	JdbcTemplate jdbc;

	@Autowired
	MutableClock clock;

	@Autowired
	PostgreSQLContainer postgres;

	private RealData real;

	/** 측정 시작 시각. 넣은 데이터(지난 알림)는 모두 이 시각 이전이다. */
	private Instant since;

	private long accountA;

	private long accountB;

	@BeforeEach
	void setUp() throws Exception {
		clock.reset();
		DatabaseCleaner.clean(jdbc);
		jdbc.execute("DROP SCHEMA IF EXISTS loadtest CASCADE");
		real = RealData.insert(jdbc, clock.instant());
		postgres.execInContainer("rm", "-rf", CONTAINER_DIR);
		postgres.execInContainer("mkdir", "-p", CONTAINER_DIR);
		since = clock.instant();
		Map<String, String> vars = new LinkedHashMap<>(scale());
		vars.put("start_at", since.toString());
		assertSucceeded(psql("seed.sql", vars));
		List<Long> accounts = jdbc.queryForList("SELECT id FROM loadtest.account ORDER BY id LIMIT 2", Long.class);
		accountA = accounts.get(0);
		accountB = accounts.get(1);
	}

	@AfterEach
	void tearDown() {
		jdbc.execute("DROP SCHEMA IF EXISTS loadtest CASCADE");
	}

	private static Map<String, String> scale() {
		Map<String, String> scale = new LinkedHashMap<>();
		scale.put("univ_teams", "1");
		scale.put("univ_team_size", "10");
		scale.put("hs_teams", "1");
		scale.put("hs_team_size", "15");
		scale.put("big_teams", "1");
		scale.put("big_team_size", "20");
		scale.put("performances_per_team", "1");
		scale.put("songs_per_performance", "2");
		scale.put("videos_per_performance", "2");
		scale.put("many_video_performances", "1");
		scale.put("many_videos", "3");
		scale.put("rooms_per_team", "1");
		scale.put("weeks", "2");
		scale.put("schedules_per_week", "1");
		scale.put("notifications_per_week", "3");
		scale.put("many_notification_accounts", "1");
		scale.put("many_notifications", "10");
		return scale;
	}

	@Test
	@DisplayName("PC1. 측정 구간의 순번이 이어지면 통과한다")
	void passesWhenContiguous() throws Exception {
		long a = lastSeq(accountA);
		long b = lastSeq(accountB);
		addNotifications(accountA, a + 1, a + 2, a + 3);
		addNotifications(accountB, b + 1);

		assertSucceeded(check());
	}

	@Test
	@DisplayName("PC2. 받는 사람 하나의 순번에 빈칸이 있으면 오류로 멈추고, 어긋난 계정 수를 알린다")
	void failsOnGap() throws Exception {
		long a = lastSeq(accountA);
		long b = lastSeq(accountB);
		addNotifications(accountA, a + 1, a + 3);
		addNotifications(accountB, b + 1, b + 2);

		ExecResult result = check();

		assertThat(result.getExitCode()).isNotZero();
		assertThat(result.getStderr()).contains("loadtest points").contains("1");
	}

	@Test
	@DisplayName("PC3. 측정 구간의 첫 순번이 그 전 마지막 순번의 다음이 아니면 오류로 멈춘다")
	void failsWhenFirstSeqSkips() throws Exception {
		long a = lastSeq(accountA);
		addNotifications(accountA, a + 2, a + 3);

		ExecResult result = check();

		assertThat(result.getExitCode()).isNotZero();
		assertThat(result.getStderr()).contains("loadtest points");
	}

	@Test
	@DisplayName("PC4. 알림함의 마지막 순번이 가장 큰 순번과 다르면 오류로 멈춘다")
	void failsWhenInboxDiffers() throws Exception {
		long a = lastSeq(accountA);
		addNotifications(accountA, a + 1, a + 2);
		jdbc.update("UPDATE notification_inbox SET last_seq = ? WHERE account_id = ?", a + 3, accountA);

		ExecResult result = check();

		assertThat(result.getExitCode()).isNotZero();
		assertThat(result.getStderr()).contains("loadtest points");
	}

	@Test
	@DisplayName("PC5. 측정용이 아닌 실제 계정은 보지 않는다(실제 계정의 순번에 빈칸이 있어도 통과한다)")
	void ignoresRealAccounts() throws Exception {
		long member = lastSeq(real.member());
		addNotifications(real.member(), member + 1, member + 5);

		assertSucceeded(check());
	}

	/** 알림함의 마지막 순번. 알림함이 없으면 0이다. */
	private long lastSeq(long accountId) {
		List<Long> found = jdbc.queryForList("SELECT last_seq FROM notification_inbox WHERE account_id = ?", Long.class,
				accountId);
		return found.isEmpty() ? 0 : found.get(0);
	}

	/** 측정 구간(since 뒤)에 그 계정의 알림을 seqs 순번으로 넣고, 알림함의 마지막 순번을 가장 큰 순번으로 맞춘다. */
	private void addNotifications(long accountId, long... seqs) {
		Long teamId = jdbc.queryForObject("SELECT team_id FROM team_member WHERE account_id = ? ORDER BY team_id LIMIT 1",
				Long.class, accountId);
		long max = 0;
		for (int i = 0; i < seqs.length; i++) {
			jdbc.update("""
					INSERT INTO notification (recipient_account_id, team_id, type, target_type, target_id, payload, created_at,
					                          seq, actor_account_id)
					VALUES (?, ?, 'SCHEDULE_CREATED', 'SCHEDULE', 1, '{}', ?, ?, ?)""", accountId, teamId,
					Timestamp.from(since.plus(Duration.ofSeconds(10 + i))), seqs[i], accountId);
			max = Math.max(max, seqs[i]);
		}
		jdbc.update("""
				INSERT INTO notification_inbox (account_id, last_seq, seen_seq) VALUES (?, ?, 0)
				ON CONFLICT (account_id) DO UPDATE SET last_seq = EXCLUDED.last_seq""", accountId, max);
	}

	private ExecResult check() throws Exception {
		return psql("points_check.sql", Map.of("since", since.toString()));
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

}
