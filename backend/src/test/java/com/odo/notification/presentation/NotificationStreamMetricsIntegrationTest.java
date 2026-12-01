package com.odo.notification.presentation;

import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.function.BooleanSupplier;

import com.odo.TestcontainersConfiguration;
import com.odo.auth.application.AccessTokenIssuer;
import com.odo.notification.application.NotificationDraft;
import com.odo.notification.application.NotificationWriter;
import com.odo.notification.application.stream.NotificationStreamRegistry;
import com.odo.support.DatabaseCleaner;
import com.odo.support.MutableClock;
import com.odo.support.SseClient;
import com.odo.support.SseClient.Event;
import com.odo.support.TestAccounts;
import com.odo.support.TestClockConfiguration;
import com.odo.support.TestStorageConfiguration;
import com.odo.support.TestTeams;
import com.odo.team.application.TeamService;
import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.DistributionSummary;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.Timer;
import io.micrometer.core.instrument.distribution.HistogramSnapshot;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.support.TransactionTemplate;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 실시간 연결(N3, N4, N5)의 지표. 13_LoadTest_spec.md의 "백엔드 적용: 계측"의 "직접 만드는 지표", 테스트 4, 12, 13.
 * NotificationStreamIntegrationTest와 같은 설정(감지 주기 100ms)으로 서버를 실제 포트로 띄운다. 서버는 하나만 둔다.
 * 지표는 테스트 전후의 차이로 본다.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
		"odo.notification.detector-enabled=true", "odo.notification.poll-interval=100ms",
		"odo.notification.heartbeat-interval=1s", "odo.notification.catch-up-limit=3" })
@ActiveProfiles("test")
@Import({ TestcontainersConfiguration.class, TestClockConfiguration.class, TestStorageConfiguration.class })
class NotificationStreamMetricsIntegrationTest {

	private static final Duration WAIT = Duration.ofSeconds(2);

	/**
	 * 앞 테스트가 닫은 연결을 서버가 빼기까지 기다리는 시간. 서버는 빈 신호(1초마다)를 쓰다 실패해야 끊긴 것을 알고,
	 * 닫힌 직후의 첫 쓰기는 버퍼에 들어가 성공할 수 있어 2초를 넘길 수 있다.
	 */
	private static final Duration CLOSE_WAIT = Duration.ofSeconds(10);

	@LocalServerPort
	int port;

	@Autowired
	AccessTokenIssuer accessTokenIssuer;

	@Autowired
	NotificationWriter writer;

	@Autowired
	NotificationStreamRegistry registry;

	@Autowired
	TeamService teamService;

	@Autowired
	TransactionTemplate transactionTemplate;

	@Autowired
	JdbcTemplate jdbc;

	@Autowired
	MutableClock clock;

	@Autowired
	MeterRegistry meterRegistry;

	private long leader;

	private long memberA;

	private long memberB;

	private long teamId;

	@BeforeEach
	void setUp() {
		DatabaseCleaner.clean(jdbc);
		clock.reset();
		leader = TestAccounts.create(jdbc, "박준하", clock.instant());
		memberA = TestAccounts.create(jdbc, "김지수", clock.instant());
		memberB = TestAccounts.create(jdbc, "이서연", clock.instant());
		teamId = teamService.createTeam(leader, "블랙홀", null, null).id();
		TestTeams.addMember(jdbc, teamId, memberA, 25, clock.instant());
		TestTeams.addMember(jdbc, teamId, memberB, 26, clock.instant());
	}

	/** 연결을 열고 첫 이벤트(다시 연결 간격)를 받는다. 이 이벤트가 오면 등록이 끝난 것이다. */
	private SseClient open(long accountId) throws Exception {
		SseClient client = SseClient.connect("http://localhost:" + port, "Bearer " + accessTokenIssuer.issue(accountId),
				"0");
		assertThat(client.status()).isEqualTo(200);
		assertThat(client.next(WAIT)).as("첫 이벤트").isNotNull();
		return client;
	}

	private double opened() {
		Counter counter = meterRegistry.find("odo.notification.stream.opened").counter();
		return counter == null ? 0 : counter.count();
	}

	private double connections() {
		return meterRegistry.get("odo.notification.connections").gauge().value();
	}

	private static void await(BooleanSupplier condition, String description) throws InterruptedException {
		await(condition, WAIT, description);
	}

	private static void await(BooleanSupplier condition, Duration timeout, String description)
			throws InterruptedException {
		long deadline = System.nanoTime() + timeout.toNanos();
		while (!condition.getAsBoolean()) {
			if (System.nanoTime() > deadline) {
				throw new AssertionError(description);
			}
			Thread.sleep(20);
		}
	}

	@Test
	@DisplayName("4. 알림 실시간 연결을 열면 연결 성공 수가 오르고, 연결 수가 하나 는다")
	void openingIncrementsOpenedAndConnections() throws Exception {
		await(() -> registry.connectionCount() == 0, CLOSE_WAIT, "앞 테스트의 연결이 닫힌다");
		double openedBefore = opened();
		double connectionsBefore = connections();

		try (SseClient client = open(memberA)) {
			assertThat(opened() - openedBefore).isEqualTo(1.0);
			assertThat(connections() - connectionsBefore).isEqualTo(1.0);
		}
	}

	@Test
	@DisplayName("12. 감지기가 돌면 확인 시간과 확인한 계정 수가 기록되고, 연결 수가 열린 연결 수와 같다")
	void detectorPollAndAccounts() throws Exception {
		await(() -> registry.connectionCount() == 0, CLOSE_WAIT, "앞 테스트의 연결이 닫힌다");
		try (SseClient a = open(memberA); SseClient b = open(memberB)) {
			Timer poll = meterRegistry.get("odo.notification.detector.poll").timer();
			DistributionSummary accounts = meterRegistry.get("odo.notification.detector.accounts").summary();
			// 두 번째 연결을 등록하기 전에 시작한 확인이 끝나도록 두 번 더 돌린 뒤부터 센다
			long pollsOpened = poll.count();
			await(() -> poll.count() >= pollsOpened + 2, "감지기가 두 번 더 돈다");
			HistogramSnapshot accountsBefore = accounts.takeSnapshot();
			long pollsBefore = poll.count();

			await(() -> poll.count() >= pollsBefore + 3, "감지기가 세 번 더 돈다");

			HistogramSnapshot accountsAfter = accounts.takeSnapshot();
			long polled = accountsAfter.count() - accountsBefore.count();
			assertThat(polled).isPositive();
			// 두 연결이 열려 있는 동안의 확인은 매번 계정 2개를 본다
			assertThat(accountsAfter.total() - accountsBefore.total()).isEqualTo(2.0 * polled);
			assertThat(registry.connectionCount()).isEqualTo(2);
			assertThat(connections()).isEqualTo(2.0);
		}
	}

	@Test
	@DisplayName("13. 알림을 연결로 보내면 전달 지연이 기록된다")
	void deliveryDelayRecorded() throws Exception {
		await(() -> registry.connectionCount() == 0, CLOSE_WAIT, "앞 테스트의 연결이 닫힌다");
		try (SseClient client = open(memberA)) {
			Timer before = meterRegistry.find("odo.notification.delivery.delay").timer();
			long countBefore = before == null ? 0 : before.count();

			transactionTemplate.executeWithoutResult(status -> writer.add(new NotificationDraft(teamId,
					"SCHEDULE_UPDATED", "SCHEDULE", 77L, leader, List.of(memberA), Map.of())));

			Event event = client.next(WAIT);
			assertThat(event).isNotNull();
			assertThat(event.event()).isEqualTo("notification");
			// 보낸 뒤에 기록하므로 받은 직후에는 아직 없을 수 있다
			await(() -> {
				Timer delay = meterRegistry.find("odo.notification.delivery.delay").timer();
				return delay != null && delay.count() - countBefore >= 1;
			}, "전달 지연이 기록된다");
			assertThat(meterRegistry.get("odo.notification.delivery.delay").timer().count() - countBefore)
				.isEqualTo(1);
		}
	}

}
