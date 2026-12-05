package com.odo.observability;

import com.odo.auth.application.AccessTokenIssuer;
import com.odo.support.DatabaseCleaner;
import com.odo.support.IntegrationTest;
import com.odo.support.MutableClock;
import com.odo.support.ObservationNames;
import com.odo.support.TestAccounts;
import com.odo.team.application.TeamService;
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
 * 보안 관측을 끈 설정. 13_LoadTest_spec.md의 "P1 개선"의 "구현과 테스트 (2, 3)".
 * 운영에서 넣는 환경 변수 이름으로 꺼서, 설정의 연결까지 본다.
 */
@IntegrationTest
@Import(ObservationNames.Config.class)
@TestPropertySource(properties = "ODO_SECURITY_OBSERVATION=false")
class SecurityObservationOffIntegrationTest {

	@Autowired
	MockMvc mockMvc;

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
	@DisplayName("ODO_SECURITY_OBSERVATION=false면 보안 관측이 생기지 않고, 연결, 쿼리, HTTP 요청의 관측은 남는다")
	void noSecurityObservation() throws Exception {
		getTeam();

		assertThat(observations.stopped()).noneMatch(name -> name.startsWith("spring.security."))
			.contains("jdbc.connection", "jdbc.query", "http.server.requests");
	}

	@Test
	@DisplayName("꺼도 인증은 그대로다. 토큰이 없거나 틀리면 401이고 보안 관측은 생기지 않는다")
	void authenticationKept() throws Exception {
		mockMvc.perform(get("/api/teams/{teamId}", teamId)).andExpect(status().isUnauthorized());
		mockMvc.perform(get("/api/teams/{teamId}", teamId).header("Authorization", "Bearer wrong-token"))
			.andExpect(status().isUnauthorized());

		assertThat(observations.stopped()).noneMatch(name -> name.startsWith("spring.security."));
	}

}
