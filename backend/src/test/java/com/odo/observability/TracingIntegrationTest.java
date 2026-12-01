package com.odo.observability;

import java.util.List;
import java.util.Queue;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.regex.Pattern;

import com.odo.auth.application.AccessTokenIssuer;
import com.odo.auth.presentation.RefreshTokenCookies;
import com.odo.support.DatabaseCleaner;
import com.odo.support.IntegrationTest;
import com.odo.support.MutableClock;
import com.odo.support.TestAccounts;
import com.odo.team.application.TeamService;
import io.micrometer.core.instrument.Meter;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.observation.Observation;
import io.micrometer.observation.ObservationHandler;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.micrometer.tracing.test.autoconfigure.AutoConfigureTracing;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * 연결 얻기와 쿼리의 추적 구간, 로그의 traceId. 13_LoadTest_spec.md의 "백엔드 적용: 계측", 테스트 5, 7.
 * 테스트는 기본으로 추적을 끄므로(@SpringBootTest) @AutoConfigureTracing으로 켜고 표본을 100%로 둔다. 보내기는 꺼져 있다.
 * 추적 구간은 관찰(Observation)에서 만들어지므로, 관찰 이름을 모으는 처리기를 하나 더 꽂아 확인한다.
 */
@IntegrationTest
@AutoConfigureTracing
@TestPropertySource(properties = "management.tracing.sampling.probability=1.0")
@Import(TracingIntegrationTest.ObservationNames.class)
@ExtendWith(OutputCaptureExtension.class)
class TracingIntegrationTest {

	/** 끝난 관찰의 이름을 모은다. */
	@TestConfiguration(proxyBeanMethods = false)
	static class ObservationNames {

		static final Queue<String> STOPPED = new ConcurrentLinkedQueue<>();

		@Bean
		ObservationHandler<Observation.Context> observationNameCollector() {
			return new ObservationHandler<>() {

				@Override
				public void onStop(Observation.Context context) {
					STOPPED.add(context.getName());
				}

				@Override
				public boolean supportsContext(Observation.Context context) {
					return true;
				}

			};
		}

	}

	/** traceId(16진수 32자)와 spanId(16진수 16자). */
	private static final Pattern TRACE_AND_SPAN = Pattern.compile("[0-9a-fA-F]{32}[-,][0-9a-fA-F]{16}");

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
		ObservationNames.STOPPED.clear();
	}

	@Test
	@DisplayName("5. 쿼리 추적 구간은 만들되 쿼리 지표(jdbc.connection, jdbc.query, jdbc.result-set)는 만들지 않는다")
	void jdbcSpansWithoutMetrics() throws Exception {
		mockMvc.perform(get("/api/teams/{teamId}", teamId).header("Authorization",
				"Bearer " + accessTokenIssuer.issue(leader)))
			.andExpect(status().isOk());

		assertThat(ObservationNames.STOPPED).contains("jdbc.connection", "jdbc.query");
		// datasource-micrometer가 관찰에서 만드는 지표(jdbc.connection, jdbc.query, jdbc.result-set과 그 .active 등).
		// Boot의 연결 풀 지표(jdbc.connections.*)는 이름이 달라 대상이 아니다
		List<String> jdbcMeters = meterRegistry.getMeters()
			.stream()
			.map(Meter::getId)
			.map(Meter.Id::getName)
			.filter(name -> name.matches("jdbc\\.(connection|query|result-set)(\\..*)?"))
			.toList();
		assertThat(jdbcMeters).isEmpty();
	}

	@Test
	@DisplayName("7. 요청 중에 남긴 로그 줄에 traceId와 spanId가 있다")
	void logLineHasTraceAndSpan(CapturedOutput output) throws Exception {
		// 없는 갱신 토큰으로 갱신하면 AuthController가 "갱신 실패"를 INFO로 남긴다
		mockMvc.perform(post("/api/auth/refresh").cookie(new Cookie(RefreshTokenCookies.NAME, "unknown-token")))
			.andExpect(status().isUnauthorized());

		String line = output.getOut()
			.lines()
			.filter(l -> l.contains("갱신 실패"))
			.reduce((first, second) -> second)
			.orElseThrow(() -> new AssertionError("갱신 실패 로그가 없다"));
		assertThat(TRACE_AND_SPAN.matcher(line).find()).as(line).isTrue();
	}

}
