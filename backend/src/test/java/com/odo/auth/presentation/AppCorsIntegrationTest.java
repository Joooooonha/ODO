package com.odo.auth.presentation;

import java.util.Arrays;

import com.odo.auth.application.AccessTokenIssuer;
import com.odo.support.DatabaseCleaner;
import com.odo.support.IntegrationTest;
import com.odo.support.MutableClock;
import com.odo.support.TestAccounts;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;

/**
 * 앱 화면의 출처에서 온 요청의 CORS. iOS는 capacitor://localhost, Android는 https://localhost다.
 */
@IntegrationTest
class AppCorsIntegrationTest {

	private static final String ALLOW_ORIGIN = "Access-Control-Allow-Origin";

	@Autowired
	MockMvc mockMvc;

	@Autowired
	JdbcTemplate jdbc;

	@Autowired
	MutableClock clock;

	@Autowired
	AccessTokenIssuer accessTokenIssuer;

	@BeforeEach
	void setUp() {
		DatabaseCleaner.clean(jdbc);
		clock.reset();
	}

	@ParameterizedTest(name = "{0} {2} {1}")
	@CsvSource({ "capacitor://localhost, /api/me, GET", "capacitor://localhost, /api/auth/app/refresh, POST",
			"https://localhost, /api/me, GET", "https://localhost, /api/auth/app/refresh, POST" })
	@DisplayName("앱 출처의 사전 요청은 필요한 헤더와 함께 허용하고, 결과를 2시간 기억하게 한다")
	void appPreflight(String origin, String path, String method) throws Exception {
		MockHttpServletResponse response = preflight(origin, path, method);

		assertThat(response.getStatus()).isEqualTo(200);
		assertThat(response.getHeader(ALLOW_ORIGIN)).isEqualTo(origin);
		assertThat(Arrays.stream(response.getHeader("Access-Control-Allow-Headers").split(","))
			.map(header -> header.trim().toLowerCase()))
			.contains("authorization", "content-type", "last-event-id");
		assertThat(response.getHeader("Access-Control-Max-Age")).isEqualTo("7200");
	}

	@Test
	@DisplayName("기존 웹 출처의 사전 요청은 계속 허용한다")
	void webPreflight() throws Exception {
		MockHttpServletResponse response = preflight("http://localhost:5173", "/api/me", "GET");

		assertThat(response.getStatus()).isEqualTo(200);
		assertThat(response.getHeader(ALLOW_ORIGIN)).isEqualTo("http://localhost:5173");
		assertThat(response.getHeader("Access-Control-Allow-Credentials")).isEqualTo("true");
	}

	@ParameterizedTest(name = "{0}")
	@ValueSource(strings = { "https://evil.example", "http://localhost", "capacitor://evil",
			"https://localhost.evil.example" })
	@DisplayName("앱 출처를 허용해도 모르는 출처의 사전 요청은 403이다")
	void unknownOrigin(String origin) throws Exception {
		assertThat(preflight("capacitor://localhost", "/api/me", "GET").getStatus()).isEqualTo(200);

		for (String path : new String[] { "/api/me", "/api/auth/app/refresh" }) {
			MockHttpServletResponse response = preflight(origin, path, "POST");

			assertThat(response.getStatus()).as(path).isEqualTo(403);
			assertThat(response.getHeader(ALLOW_ORIGIN)).as(path).isNull();
		}
	}

	@ParameterizedTest(name = "{0}")
	@ValueSource(strings = { "capacitor://localhost", "https://localhost" })
	@DisplayName("앱 출처에서 온 실제 요청의 응답에도 허용 출처 헤더가 붙는다")
	void appActualRequest(String origin) throws Exception {
		String accessToken = accessTokenIssuer.issue(TestAccounts.create(jdbc, "박준하", clock.instant()));

		MockHttpServletResponse response = mockMvc
			.perform(get("/api/me").header("Origin", origin).header("Authorization", "Bearer " + accessToken))
			.andReturn()
			.getResponse();

		assertThat(response.getStatus()).isEqualTo(200);
		assertThat(response.getHeader(ALLOW_ORIGIN)).isEqualTo(origin);
	}

	private MockHttpServletResponse preflight(String origin, String path, String method) throws Exception {
		return mockMvc
			.perform(options("https://odostudio.site" + path).header("Origin", origin)
				.header("Access-Control-Request-Method", method)
				.header("Access-Control-Request-Headers", "authorization, content-type, last-event-id"))
			.andReturn()
			.getResponse();
	}

}
