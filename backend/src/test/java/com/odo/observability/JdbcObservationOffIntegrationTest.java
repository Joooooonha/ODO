package com.odo.observability;

import com.odo.auth.application.AccessTokenIssuer;
import com.odo.support.DatabaseCleaner;
import com.odo.support.IntegrationTest;
import com.odo.support.MutableClock;
import com.odo.support.ObservationNames;
import com.odo.support.TestAccounts;
import com.odo.team.application.TeamService;
import io.micrometer.core.instrument.MeterRegistry;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * JDBC 관측을 끈 설정. 13_LoadTest_spec.md의 "P1 개선"의 "구현과 테스트 (2, 3)".
 * 운영에서 넣는 환경 변수 이름으로 꺼서, 설정의 연결까지 본다.
 */
@IntegrationTest
@Import(ObservationNames.Config.class)
@TestPropertySource(properties = "ODO_JDBC_OBSERVATION=false")
class JdbcObservationOffIntegrationTest {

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

	@Autowired
	ObservationNames observations;

	private long leader;

	private long teamId;

	@BeforeEach
	void setUp() {
		DatabaseCleaner.clean(jdbc);
		clock.reset();
		leader = TestAccounts.create(jdbc, "박준하", clock.instant());
		teamId = teamService.createTeam(leader, "블랙홀", null, null).id();
		observations.clear();
	}

	private void getTeam() throws Exception {
		mockMvc.perform(get("/api/teams/{teamId}", teamId).header("Authorization",
				"Bearer " + accessTokenIssuer.issue(leader)))
			.andExpect(status().isOk());
	}

	@Test
	@DisplayName("ODO_JDBC_OBSERVATION=false면 연결과 쿼리의 관측이 생기지 않고, 보안과 HTTP 요청의 관측은 남는다")
	void noJdbcObservation() throws Exception {
		getTeam();

		assertThat(observations.stopped()).noneMatch(name -> name.startsWith("jdbc."))
			.contains("http.server.requests")
			.anyMatch(name -> name.startsWith("spring.security."));
	}

	@Test
	@DisplayName("꺼도 연결 풀(Hikari)의 지표는 남는다")
	void poolMetricsKept() throws Exception {
		getTeam();

		assertThat(meterRegistry.get("hikaricp.connections.acquire").timer().count()).isPositive();
	}

}
