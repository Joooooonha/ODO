package com.odo.observability;

import java.time.Duration;
import java.util.Arrays;
import java.util.List;

import com.odo.auth.application.AccessTokenIssuer;
import com.odo.support.DatabaseCleaner;
import com.odo.support.IntegrationTest;
import com.odo.support.MutableClock;
import com.odo.support.TestAccounts;
import com.odo.team.application.TeamService;
import io.micrometer.core.instrument.Meter;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.Timer;
import io.micrometer.core.instrument.distribution.CountAtBucket;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * 응답 시간 분포의 구간과 경로 라벨. 13_LoadTest_spec.md의 "백엔드 적용: 계측"의 "지표 설정", 테스트 1~3.
 * 테스트는 보내기를 끄고 Boot가 두는 메모리 안의 레지스트리로 값을 본다. 구간 설정은 레지스트리 종류와 관계없이 같다.
 */
@IntegrationTest
class MetricsIntegrationTest {

	/** 5, 10, 25, 50, 100, 250, 500ms, 1, 2.5, 5초. */
	private static final List<Duration> BUCKETS = List.of(Duration.ofMillis(5), Duration.ofMillis(10),
			Duration.ofMillis(25), Duration.ofMillis(50), Duration.ofMillis(100), Duration.ofMillis(250),
			Duration.ofMillis(500), Duration.ofSeconds(1), Duration.ofMillis(2500), Duration.ofSeconds(5));

	@Autowired
	MockMvc mockMvc;

	@Autowired
	MeterRegistry meterRegistry;

	@Autowired
	AccessTokenIssuer accessTokenIssuer;

	@Autowired
	TeamService teamService;

	@Autowired
	JdbcTemplate jdbc;

	@Autowired
	MutableClock clock;

	private long leader;

	private long teamId;

	@BeforeEach
	void setUp() {
		DatabaseCleaner.clean(jdbc);
		clock.reset();
		leader = TestAccounts.create(jdbc, "박준하", clock.instant());
		teamId = teamService.createTeam(leader, "블랙홀", null, null).id();
	}

	private void getTeam() throws Exception {
		mockMvc.perform(get("/api/teams/{teamId}", teamId).header("Authorization",
				"Bearer " + accessTokenIssuer.issue(leader)))
			.andExpect(status().isOk());
	}

	private static List<Duration> bucketsOf(Timer timer) {
		return Arrays.stream(timer.takeSnapshot().histogramCounts())
			.mapToDouble(CountAtBucket::bucket)
			.mapToObj(nanos -> Duration.ofNanos((long) nanos))
			.toList();
	}

	@Test
	@DisplayName("1. API 응답 시간 분포에 10개 구간(5ms~5초)이 있다")
	void httpServerRequestsBuckets() throws Exception {
		getTeam();

		Timer timer = meterRegistry.get("http.server.requests").tag("uri", "/api/teams/{teamId}").timer();
		assertThat(bucketsOf(timer)).containsExactlyElementsOf(BUCKETS);
	}

	@Test
	@DisplayName("2. 경로 라벨이 ID가 아니라 경로 틀(/api/teams/{teamId})이다")
	void uriTagIsTemplate() throws Exception {
		getTeam();

		assertThat(meterRegistry.find("http.server.requests").tag("uri", "/api/teams/{teamId}").timer())
			.isNotNull();
		List<String> uris = meterRegistry.find("http.server.requests")
			.meters()
			.stream()
			.map(Meter::getId)
			.map(id -> id.getTag("uri"))
			.toList();
		assertThat(uris).noneMatch(uri -> uri != null && uri.contains(String.valueOf(teamId)));
	}

	@Test
	@DisplayName("3. 연결 획득 대기 시간 분포에 같은 10개 구간이 있다")
	void connectionAcquireBuckets() throws Exception {
		getTeam();

		Timer timer = meterRegistry.get("hikaricp.connections.acquire").timer();
		assertThat(timer.count()).isPositive();
		assertThat(bucketsOf(timer)).containsExactlyElementsOf(BUCKETS);
	}

}
