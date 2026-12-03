package com.odo.notification.presentation;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.stream.LongStream;

import com.odo.OdoApplication;
import com.odo.TestcontainersConfiguration;
import com.odo.auth.application.AccessTokenIssuer;
import com.odo.support.DatabaseCleaner;
import com.odo.support.MutableClock;
import com.odo.support.SseClient;
import com.odo.support.SseClient.Event;
import com.odo.support.TestAccounts;
import com.odo.support.TestClockConfiguration;
import com.odo.support.TestStorageConfiguration;
import com.odo.support.TestTeams;
import com.odo.team.application.TeamService;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.testcontainers.postgresql.PostgreSQLContainer;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 서버 두 대에서 같은 사람에게 알림을 동시에 만드는 경우. 11_Notification_spec.md의 "실시간 (통합)"의 "서버 두 대, 동시에 만들기",
 * 13_LoadTest_spec.md의 "여러 서버 완료 기준의 검증". 1차는 파드 1개라 운영에서 생기지 않는 경우를 자동 테스트로 본다.
 * 이 서버(서버 1)를 실제 포트로 띄우고, 같은 PostgreSQL 컨테이너를 쓰는 서버 2를 다른 포트로 띄운다(NotificationStreamIntegrationTest와 같다).
 * 팀원 A는 두 팀에 속한다. 두 팀의 팀장이 두 서버의 API로 일정을 동시에 만들고, 일정마다 필수 참여자인 팀원 A에게 알림이 간다.
 * 같은 팀의 일정 만들기는 팀 행 잠금으로 차례로 줄을 서서 알림함 순번에 동시에 닿지 않는다. 그래서 서로 다른 팀에서 동시에 만든다.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
		"odo.notification.detector-enabled=true", "odo.notification.poll-interval=100ms",
		"odo.notification.heartbeat-interval=1s" })
@ActiveProfiles("test")
@Import({ TestcontainersConfiguration.class, TestClockConfiguration.class, TestStorageConfiguration.class })
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class MultiServerNotificationIntegrationTest {

	/** 서버마다 동시에 만드는 일정 수. */
	private static final int PER_SERVER = 10;

	private static final Duration WAIT = Duration.ofSeconds(10);

	private static final String[] SERVER2_PROPERTIES = { "odo.notification.detector-enabled=true",
			"odo.notification.poll-interval=100ms", "odo.notification.heartbeat-interval=1s" };

	private static final HttpClient HTTP = HttpClient.newHttpClient();

	@LocalServerPort
	int port;

	@Autowired
	PostgreSQLContainer postgres;

	@Autowired
	AccessTokenIssuer accessTokenIssuer;

	@Autowired
	TeamService teamService;

	@Autowired
	JdbcTemplate jdbc;

	@Autowired
	MutableClock clock;

	private ConfigurableApplicationContext server2;

	/** 팀 둘. 팀마다 팀장이 다르다. */
	private final long[] leaders = new long[2];

	private final long[] teams = new long[2];

	private long memberA;

	@BeforeAll
	void startServer2() {
		List<String> properties = new ArrayList<>(List.of(SERVER2_PROPERTIES));
		properties.add("server.port=0");
		properties.add("spring.datasource.url=" + postgres.getJdbcUrl());
		properties.add("spring.datasource.username=" + postgres.getUsername());
		properties.add("spring.datasource.password=" + postgres.getPassword());
		server2 = new SpringApplicationBuilder(OdoApplication.class, TestClockConfiguration.class,
				TestStorageConfiguration.class)
			.profiles("test")
			.run(properties.stream().map(property -> "--" + property).toArray(String[]::new));
	}

	@AfterAll
	void stopServer2() {
		if (server2 != null) {
			server2.close();
		}
	}

	@BeforeEach
	void setUp() {
		DatabaseCleaner.clean(jdbc);
		clock.reset();
		server2.getBean(MutableClock.class).reset();
		memberA = TestAccounts.create(jdbc, "김지수", clock.instant());
		for (int t = 0; t < 2; t++) {
			leaders[t] = TestAccounts.create(jdbc, "팀장 " + t, clock.instant());
			teams[t] = teamService.createTeam(leaders[t], "팀 " + t, null, null).id();
			TestTeams.addMember(jdbc, teams[t], memberA, 25, clock.instant());
		}
	}

	private String server1() {
		return "http://localhost:" + port;
	}

	private String server2Url() {
		return "http://localhost:" + server2.getEnvironment().getProperty("local.server.port");
	}

	/** 팀 t에 팀원 A를 필수 참여자로 둔 일정을 만든다. 만들면 팀원 A에게 알림이 하나 간다. */
	private int createSchedule(String baseUrl, int t, int index) throws Exception {
		String body = """
				{"title":"동시 일정 %d","startAt":"2026-11-25T19:00:00+09:00","durationMinutes":120,
				 "votingEnabled":false,"requiredAccountIds":[%d]}""".formatted(index, memberA);
		HttpRequest request = HttpRequest.newBuilder(URI.create(baseUrl + "/api/teams/" + teams[t] + "/schedules"))
			.header("Authorization", "Bearer " + accessTokenIssuer.issue(leaders[t]))
			.header("Content-Type", "application/json")
			.POST(HttpRequest.BodyPublishers.ofString(body))
			.build();
		return HTTP.send(request, HttpResponse.BodyHandlers.ofString()).statusCode();
	}

	/** 두 서버에 일정 만들기를 PER_SERVER개씩 한꺼번에 보내고, 응답 코드를 돌려준다. 서버마다 두 팀에 번갈아 만든다. */
	private List<Integer> createOnBothServersAtOnce() throws Exception {
		int total = PER_SERVER * 2;
		ExecutorService executor = Executors.newFixedThreadPool(total);
		CountDownLatch start = new CountDownLatch(1);
		try {
			List<Future<Integer>> futures = new ArrayList<>();
			for (int i = 0; i < total; i++) {
				String baseUrl = i % 2 == 0 ? server1() : server2Url();
				int team = (i / 2) % 2;
				int index = i;
				Callable<Integer> task = () -> {
					start.await();
					return createSchedule(baseUrl, team, index);
				};
				futures.add(executor.submit(task));
			}
			start.countDown();
			List<Integer> statuses = new ArrayList<>();
			for (Future<Integer> future : futures) {
				statuses.add(future.get());
			}
			return statuses;
		}
		finally {
			executor.shutdownNow();
		}
	}

	@Test
	@DisplayName("두 서버의 API로 같은 사람에게 알림을 동시에 만들면 순번이 빈칸과 겹침 없이 이어지고, 연결 하나가 모두 순번 순서대로 한 번씩 받는다")
	void concurrentCreationOnBothServers() throws Exception {
		int total = PER_SERVER * 2;
		try (SseClient client = SseClient.connect(server1(), "Bearer " + accessTokenIssuer.issue(memberA), "0")) {
			assertThat(client.status()).isEqualTo(200);
			assertThat(client.next(WAIT)).as("첫 이벤트(다시 연결 간격)").isNotNull();

			assertThat(createOnBothServersAtOnce()).containsOnly(201);

			List<Long> seqs = jdbc.queryForList(
					"SELECT seq FROM notification WHERE recipient_account_id = ? ORDER BY seq", Long.class, memberA);
			assertThat(seqs).containsExactlyElementsOf(LongStream.rangeClosed(1, total).boxed().toList());
			assertThat(jdbc.queryForObject("SELECT last_seq FROM notification_inbox WHERE account_id = ?", Long.class,
					memberA)).isEqualTo(total);

			List<String> received = new ArrayList<>();
			while (received.size() < total) {
				Event event = client.next(WAIT);
				if (event == null) {
					break;
				}
				if ("notification".equals(event.event())) {
					received.add(event.id());
				}
			}
			assertThat(received).containsExactlyElementsOf(
					LongStream.rangeClosed(1, total).mapToObj(String::valueOf).toList());
			assertThat(client.next(Duration.ofMillis(500))).as("더 오는 알림이 없다(빈 신호는 괜찮다)")
				.satisfiesAnyOf(event -> assertThat(event).isNull(),
						event -> assertThat(event.comment()).isTrue());
		}
	}

}
