package com.odo.schedule.presentation;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import com.jayway.jsonpath.JsonPath;
import com.odo.OdoApplication;
import com.odo.TestcontainersConfiguration;
import com.odo.auth.application.AccessTokenIssuer;
import com.odo.schedule.application.VoteProcessor;
import com.odo.support.DatabaseCleaner;
import com.odo.support.MutableClock;
import com.odo.support.TestAccounts;
import com.odo.support.TestClockConfiguration;
import com.odo.support.TestStorageConfiguration;
import com.odo.support.TestTeams;
import com.odo.team.application.TeamService;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.RepeatedTest;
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
 * 서버 두 대의 투표 작업자가 일을 나누는 경우. 03_Schedule_spec.md의 "참여 투표 (통합)"의 "서버 두 대",
 * 13_LoadTest_spec.md의 "여러 서버 완료 기준의 검증". 1차는 파드 1개라 운영에서 생기지 않는 경우를 자동 테스트로 본다.
 * 같은 PostgreSQL 컨테이너를 쓰는 서버 2를 띄운다. 작업자는 꺼 두고(test 프로필) 두 서버의 processDue()를 동시에 부른다.
 * 서버마다 시계(MutableClock)가 따로라 두 시계를 같은 시각으로 맞춘다. 동시성 테스트라 5번 반복한다.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("test")
@Import({ TestcontainersConfiguration.class, TestClockConfiguration.class, TestStorageConfiguration.class })
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class MultiServerVoteIntegrationTest {

	private static final Instant T0 = MutableClock.DEFAULT_START;

	private static final Duration W = Duration.ofSeconds(4);

	private static final int SCHEDULES = 6;

	private static final int VOTERS = 6;

	private static final int CAPACITY = 3;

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

	@Autowired
	VoteProcessor voteProcessor;

	private ConfigurableApplicationContext server2;

	private long leader;

	private long teamId;

	private List<Long> voters;

	@BeforeAll
	void startServer2() {
		List<String> properties = new ArrayList<>();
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
		setClocks(T0);
		leader = TestAccounts.create(jdbc, "박준하", T0);
		teamId = teamService.createTeam(leader, "블랙홀", null, null).id();
		voters = new ArrayList<>();
		for (int i = 0; i < VOTERS; i++) {
			long voter = TestAccounts.create(jdbc, "팀원 " + i, T0);
			TestTeams.addMember(jdbc, teamId, voter, 25, T0);
			voters.add(voter);
		}
	}

	/** 두 서버의 시계를 같은 시각으로 맞춘다. */
	private void setClocks(Instant at) {
		clock.set(at);
		server2.getBean(MutableClock.class).set(at);
	}

	private String server1() {
		return "http://localhost:" + port;
	}

	private String server2Url() {
		return "http://localhost:" + server2.getEnvironment().getProperty("local.server.port");
	}

	private HttpResponse<String> post(String baseUrl, String path, long accountId, String body) throws Exception {
		HttpRequest request = HttpRequest.newBuilder(URI.create(baseUrl + path))
			.header("Authorization", "Bearer " + accessTokenIssuer.issue(accountId))
			.header("Content-Type", "application/json")
			.POST(HttpRequest.BodyPublishers.ofString(body))
			.build();
		return HTTP.send(request, HttpResponse.BodyHandlers.ofString());
	}

	/** 정원 CAPACITY명인 투표 일정을 서버 1에서 만든다. 팀원은 모두 선택 참여다. */
	private long votingSchedule(int index) throws Exception {
		String body = """
				{"title":"투표 일정 %d","startAt":"2026-11-25T19:00:00+09:00","durationMinutes":120,
				 "votingEnabled":true,"voteDeadline":"2026-11-24T19:00:00+09:00","capacity":%d}"""
			.formatted(index, CAPACITY);
		HttpResponse<String> response = post(server1(), "/api/teams/" + teamId + "/schedules", leader, body);
		assertThat(response.statusCode()).as(response.body()).isEqualTo(201);
		return ((Number) JsonPath.read(response.body(), "$.id")).longValue();
	}

	/** 두 서버의 processDue()를 한꺼번에 부르고, 각자 처리한 요청 수를 돌려준다. */
	private List<Integer> processOnBothServersAtOnce() throws Exception {
		List<VoteProcessor> processors = List.of(voteProcessor, server2.getBean(VoteProcessor.class));
		ExecutorService executor = Executors.newFixedThreadPool(processors.size());
		CountDownLatch start = new CountDownLatch(1);
		try {
			List<Future<Integer>> futures = new ArrayList<>();
			for (VoteProcessor processor : processors) {
				futures.add(executor.submit(() -> {
					start.await();
					return processor.processDue();
				}));
			}
			start.countDown();
			List<Integer> processed = new ArrayList<>();
			for (Future<Integer> future : futures) {
				processed.add(future.get());
			}
			return processed;
		}
		finally {
			executor.shutdownNow();
		}
	}

	@RepeatedTest(5)
	@DisplayName("두 서버가 번갈아 받은 투표를 두 서버의 작업자가 동시에 처리하면, 두 번 처리되지 않고 일정마다 도착 순서대로 정원이 찬다")
	void workersOnBothServers() throws Exception {
		List<Long> schedules = new ArrayList<>();
		for (int s = 0; s < SCHEDULES; s++) {
			schedules.add(votingSchedule(s));
		}
		// 도착 시각이 겹치지 않게 1ms씩 늘리며 두 서버에 번갈아 보낸다. 같은 일정 안에서는 투표한 순서가 도착 순서다
		int sent = 0;
		for (int v = 0; v < VOTERS; v++) {
			for (long scheduleId : schedules) {
				setClocks(T0.plusMillis(1 + sent));
				String baseUrl = sent % 2 == 0 ? server1() : server2Url();
				HttpResponse<String> response = post(baseUrl, "/api/schedules/" + scheduleId + "/votes", voters.get(v),
						"{\"choice\":\"YES\"}");
				assertThat(response.statusCode()).as(response.body()).isEqualTo(202);
				sent++;
			}
		}

		setClocks(T0.plusMillis(1 + sent).plus(W).plusSeconds(1));
		List<Integer> processed = processOnBothServersAtOnce();

		assertThat(processed.stream().mapToInt(Integer::intValue).sum()).as("두 서버가 처리한 수의 합").isEqualTo(sent);
		for (long scheduleId : schedules) {
			List<String> statuses = jdbc.queryForList(
					"SELECT status FROM vote_request WHERE schedule_id = ? ORDER BY arrived_at, id", String.class,
					scheduleId);
			List<String> expected = new ArrayList<>();
			for (int i = 0; i < VOTERS; i++) {
				expected.add(i < CAPACITY ? "CONFIRMED" : "FULL");
			}
			assertThat(statuses).as("일정 " + scheduleId).containsExactlyElementsOf(expected);
		}
	}

}
