package com.odo.auth.presentation;

import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.concurrent.atomic.AtomicInteger;

import com.odo.auth.application.AccessTokenIssuer;
import com.odo.auth.application.RefreshTokenService;
import com.odo.support.Concurrently;
import com.odo.support.DatabaseCleaner;
import com.odo.support.FakeKakaoIntegrationTest;
import com.odo.support.TestAccounts;
import com.odo.support.TestCookies;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.ResultActions;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * 앱의 갱신과 로그아웃. 갱신 토큰을 본문으로 주고받는다. 15_MobileApp_spec.md의 "앱의 토큰 보관", "갱신 응답 유실".
 * 앱 토큰은 실제 로그인 단계를 거쳐 받는다. T1은 로그인으로 받은 토큰, T2부터는 갱신으로 받은 토큰이다.
 */
class AppRefreshIntegrationTest extends FakeKakaoIntegrationTest {

	private static final String APP_REFRESH = "/api/auth/app/refresh";

	private static final String APP_LOGOUT = "/api/auth/app/logout";

	/** 10초 유예를 넘긴 시간 */
	private static final Duration AFTER_GRACE = Duration.ofSeconds(11);

	@Autowired
	RefreshTokenService refreshTokenService;

	@Autowired
	AccessTokenIssuer accessTokenIssuer;

	@Nested
	@DisplayName("갱신")
	class Refresh {

		@Test
		@DisplayName("갱신하면 30분짜리 접근 토큰과 30일짜리 새 갱신 토큰을 본문으로 받고, 쿠키는 없으며, 쓴 토큰에는 사용 시각이 기록된다")
		void rotates() throws Exception {
			String t1 = appLogin().refreshToken();
			clock.advance(Duration.ofDays(1));

			MockHttpServletResponse response = refresh(t1).andReturn().getResponse();

			assertThat(response.getStatus()).isEqualTo(200);
			assertThat(AppRefreshIntegrationTest.<String>read(response, "$.accessToken")).isNotBlank();
			assertThat(AppRefreshIntegrationTest.<Integer>read(response, "$.expiresIn")).isEqualTo(1800);
			String t2 = read(response, "$.refreshToken");
			assertThat(t2).isNotBlank().isNotEqualTo(t1);
			assertThat(response.getHeaders("Set-Cookie")).isEmpty();
			assertThat(usedAt(t1)).isEqualTo(clock.instant());
			assertThat(usedAt(t2)).isNull();
			assertThat(expiresAt(t2)).isEqualTo(clock.instant().plus(Duration.ofDays(30)));
			assertThat(column(t2, "client")).isEqualTo("APP");
			assertThat(column(t2, "parent_id")).isEqualTo(column(t1, "id"));
		}

		@Test
		@DisplayName("쓴 지 10초 안에 같은 토큰이 다시 오면 접근 토큰만 주고 refreshToken은 null이다")
		void withinGracePeriod() throws Exception {
			String t1 = appLogin().refreshToken();
			String t2 = rotate(t1);

			clock.advance(Duration.ofSeconds(10));
			MockHttpServletResponse response = refresh(t1).andReturn().getResponse();

			assertThat(response.getStatus()).isEqualTo(200);
			assertThat(AppRefreshIntegrationTest.<String>read(response, "$.accessToken")).isNotBlank();
			assertThat(AppRefreshIntegrationTest.<Map<String, Object>>read(response, "$"))
				.containsEntry("refreshToken", null);
			assertThat(count("refresh_token")).isEqualTo(2);
			assertThat(usedAt(t2)).isNull();
		}

		@Test
		@DisplayName("발급 뒤 30일이 지난 갱신 토큰은 401 REFRESH_FAILED다")
		void expired() throws Exception {
			String t1 = appLogin().refreshToken();
			String other = appLogin().refreshToken();

			clock.advance(Duration.ofDays(30).minusSeconds(1));
			rotate(other);
			clock.advance(Duration.ofSeconds(2));

			assertRefreshFailed(t1);
		}

		@Test
		@DisplayName("이미 쓴 토큰이 만료된 뒤에 오면, 이어받은 토큰이 안 쓰였어도 401 REFRESH_FAILED다")
		void expiredUsedToken() throws Exception {
			String t1 = appLogin().refreshToken();
			clock.advance(Duration.ofDays(29));
			rotate(t1);

			clock.advance(Duration.ofDays(1).plusSeconds(1));

			assertRefreshFailed(t1);
			assertThat(count("refresh_token")).isEqualTo(2);
		}

		@Test
		@DisplayName("DB에 없는 갱신 토큰은 401 REFRESH_FAILED다")
		void unknown() throws Exception {
			rotate(appLogin().refreshToken());

			assertRefreshFailed("unknown-token-value");
		}

		@ParameterizedTest(name = "{0}")
		@ValueSource(strings = { "{}", "{\"refreshToken\":null}", "{\"refreshToken\":\"\"}",
				"{\"refreshToken\":\"   \"}" })
		@DisplayName("refreshToken이 없거나 빈 값이면 400 INVALID_REQUEST다")
		void missingToken(String body) throws Exception {
			rotate(appLogin().refreshToken());

			assertError(postRaw(APP_REFRESH, body).andReturn().getResponse(), 400, "INVALID_REQUEST");
		}

	}

	@Nested
	@DisplayName("갱신 응답 유실")
	class LostResponse {

		@Test
		@DisplayName("이어받은 T2가 안 쓰였으면 10초가 지난 T1에 새 토큰 T3를 주고, T2는 지우지 않고 쓴 것으로 표시한다")
		void reissues() throws Exception {
			String t1 = appLogin().refreshToken();
			String t2 = rotate(t1);

			clock.advance(AFTER_GRACE);
			String t3 = rotate(t1);

			assertThat(t3).isNotEqualTo(t1).isNotEqualTo(t2);
			assertThat(usedAt(t2)).isEqualTo(clock.instant());
			assertThat(column(t3, "parent_id")).isEqualTo(column(t1, "id"));
			assertThat(column(t3, "client")).isEqualTo("APP");
			assertThat(count("refresh_token")).isEqualTo(3);
			rotate(t3);
		}

		@Test
		@DisplayName("T3의 응답도 유실되어 10초 뒤 T1이 또 오면 새 토큰 T4를 준다")
		void reissuesAgain() throws Exception {
			String t1 = appLogin().refreshToken();
			rotate(t1);
			clock.advance(AFTER_GRACE);
			String t3 = rotate(t1);

			clock.advance(AFTER_GRACE);
			String t4 = rotate(t1);

			assertThat(t4).isNotEqualTo(t3);
			assertThat(usedAt(t3)).isEqualTo(clock.instant());
			assertThat(count("refresh_token")).isEqualTo(4);
			rotate(t4);
		}

		@Test
		@DisplayName("다시 발급한 지 10초 안에 T1이 또 오면 접근 토큰만 주고 T3는 그대로 쓸 수 있다")
		void graceAfterReissue() throws Exception {
			String t1 = appLogin().refreshToken();
			rotate(t1);
			clock.advance(AFTER_GRACE);
			String t3 = rotate(t1);

			clock.advance(Duration.ofSeconds(10));
			MockHttpServletResponse response = refresh(t1).andReturn().getResponse();

			assertThat(response.getStatus()).isEqualTo(200);
			assertThat(AppRefreshIntegrationTest.<Map<String, Object>>read(response, "$"))
				.containsEntry("refreshToken", null);
			assertThat(count("refresh_token")).isEqualTo(3);
			rotate(t3);
		}

		@Test
		@DisplayName("이어받은 T2가 이미 쓰였으면 10초가 지난 T1은 도난으로 보고 family를 모두 지운다")
		void theftWhenChildWasUsed() throws Exception {
			String t1 = appLogin().refreshToken();
			String t2 = rotate(t1);
			String t3 = rotate(t2);

			clock.advance(AFTER_GRACE);
			assertRefreshFailed(t1);

			assertRefreshFailed(t3);
			assertThat(count("refresh_token")).isZero();
		}

		@Test
		@DisplayName("이어받은 T2가 쓰인 뒤 10초가 지난 T1이 동시에 여러 번 와도 모두 거부한다")
		void concurrentTheft() throws Exception {
			for (int round = 0; round < 10; round++) {
				String t1 = appLogin().refreshToken();
				rotate(rotate(t1));
				clock.advance(AFTER_GRACE);

				List<MockHttpServletResponse> responses = Concurrently.run(4, () -> refresh(t1));

				assertThat(Concurrently.statuses(responses)).as("round %d", round).containsOnly(401);
				assertThat(count("refresh_token")).as("round %d", round).isZero();
			}
		}

		@Test
		@DisplayName("다시 발급하며 쓴 것으로 표시한 T2가 10초 뒤에 오면 도난으로 보고 T3까지 무효로 한다")
		void theftWhenReplacedTokenReturns() throws Exception {
			String t1 = appLogin().refreshToken();
			String t2 = rotate(t1);
			clock.advance(AFTER_GRACE);
			String t3 = rotate(t1);

			clock.advance(AFTER_GRACE);
			assertRefreshFailed(t2);

			assertRefreshFailed(t3);
			assertThat(count("refresh_token")).isZero();
		}

		@Test
		@DisplayName("10초가 지난 T1이 동시에 여러 번 와도 모두 성공하고 새 토큰은 하나만 생긴다")
		void concurrentReissue() throws Exception {
			for (int round = 0; round < 10; round++) {
				DatabaseCleaner.clean(jdbc);
				String t1 = appLogin().refreshToken();
				rotate(t1);
				clock.advance(AFTER_GRACE);

				List<MockHttpServletResponse> responses = Concurrently.run(4, () -> refresh(t1));

				assertThat(Concurrently.statuses(responses)).as("round %d", round).containsOnly(200);
				List<String> newTokens = responses.stream().map(response -> {
					try {
						return AppRefreshIntegrationTest.<String>read(response, "$.refreshToken");
					}
					catch (Exception ex) {
						throw new IllegalStateException(ex);
					}
				}).filter(Objects::nonNull).toList();
				assertThat(newTokens).as("round %d", round).hasSize(1);
				assertThat(count("refresh_token")).as("round %d", round).isEqualTo(3);
				rotate(newTokens.getFirst());
			}
		}

		@Test
		@DisplayName("한 앱 로그인의 도난 탐지는 같은 계정의 다른 앱 로그인에 영향을 주지 않는다")
		void otherFamilyUnaffected() throws Exception {
			String phone = appLogin().refreshToken();
			String tablet = appLogin().refreshToken();
			rotate(rotate(phone));

			clock.advance(AFTER_GRACE);
			assertRefreshFailed(phone);

			rotate(tablet);
		}

	}

	@Nested
	@DisplayName("웹과 앱의 구분")
	class WebAndApp {

		@Test
		@DisplayName("웹 토큰을 앱용 갱신에 보내면 401이고, 그 토큰은 웹에서 계속 쓸 수 있다")
		void webTokenOnAppApi() throws Exception {
			rotate(appLogin().refreshToken());
			String web = webToken();

			assertRefreshFailed(web);

			assertThat(column(web, "client")).isEqualTo("WEB");
			assertThat(usedAt(web)).isNull();
			MockHttpServletResponse response = webRefresh(web);
			assertThat(response.getStatus()).isEqualTo(200);
			TestCookies.requireSetCookieHeader(response, REFRESH_COOKIE);
		}

		@Test
		@DisplayName("앱 토큰을 ODO_RT 쿠키로 웹 갱신에 보내면 401이고, 그 토큰은 앱에서 계속 쓸 수 있다")
		void appTokenOnWebApi() throws Exception {
			String app = appLogin().refreshToken();

			assertError(webRefresh(app), 401, "REFRESH_FAILED");

			assertThat(usedAt(app)).isNull();
			rotate(app);
		}

		@Test
		@DisplayName("앱용 갱신은 ODO_RT 쿠키를 읽지 않아, 쿠키만 보내고 본문이 비면 400 INVALID_REQUEST다")
		void appApiIgnoresCookie() throws Exception {
			String app = appLogin().refreshToken();

			MockHttpServletResponse response = mockMvc
				.perform(post(APP_REFRESH).cookie(new Cookie(REFRESH_COOKIE, app))
					.contentType(MediaType.APPLICATION_JSON)
					.content("{}"))
				.andReturn()
				.getResponse();

			assertError(response, 400, "INVALID_REQUEST");
			assertThat(usedAt(app)).isNull();
			rotate(app);
		}

		@Test
		@DisplayName("웹용 갱신은 본문의 토큰을 읽지 않아, 쿠키 없이 본문만 보내면 401 REFRESH_FAILED다")
		void webApiIgnoresBody() throws Exception {
			String web = webToken();

			MockHttpServletResponse response = postJson("/api/auth/refresh", Map.of("refreshToken", web))
				.andReturn()
				.getResponse();

			assertError(response, 401, "REFRESH_FAILED");
			assertThat(webRefresh(web).getStatus()).isEqualTo(200);
		}

		@Test
		@DisplayName("웹의 규칙은 바뀌지 않아, 이어받은 토큰이 안 쓰였어도 10초가 지난 웹 토큰은 401이다")
		void webRuleUnchanged() throws Exception {
			String web = webToken();
			MockHttpServletResponse first = webRefresh(web);
			assertThat(first.getStatus()).isEqualTo(200);
			String second = TestCookies.value(TestCookies.requireSetCookieHeader(first, REFRESH_COOKIE));

			clock.advance(AFTER_GRACE);
			assertError(webRefresh(web), 401, "REFRESH_FAILED");

			assertError(webRefresh(second), 401, "REFRESH_FAILED");
			assertThat(count("refresh_token")).isZero();
		}

	}

	@Nested
	@DisplayName("로그아웃")
	class Logout {

		@Test
		@DisplayName("로그아웃하면 204이고 그 갱신 토큰으로 더는 갱신할 수 없다")
		void logout() throws Exception {
			String token = appLogin().refreshToken();

			assertLoggedOut(token);

			assertRefreshFailed(token);
		}

		@Test
		@DisplayName("갱신해서 받은 토큰으로 로그아웃하면 그 family 전체가 무효가 된다")
		void logoutAfterRotation() throws Exception {
			String t1 = appLogin().refreshToken();
			String t2 = rotate(t1);

			assertLoggedOut(t2);

			assertThat(count("refresh_token")).isZero();
			assertRefreshFailed(t1);
		}

		@Test
		@DisplayName("갱신과 동시에 로그아웃해도 새로 발급한 토큰이 남지 않는다")
		void logoutDuringRefresh() throws Exception {
			for (int round = 0; round < 20; round++) {
				String token = appLogin().refreshToken();
				AtomicInteger turn = new AtomicInteger();

				Concurrently.run(2, () -> turn.getAndIncrement() == 0 ? refresh(token)
						: postJson(APP_LOGOUT, Map.of("refreshToken", token)));

				assertThat(count("refresh_token")).as("round %d", round).isZero();
			}
		}

		@Test
		@DisplayName("로그아웃은 다른 기기의 로그인에 영향을 주지 않는다")
		void otherDeviceUnaffected() throws Exception {
			String phone = appLogin().refreshToken();
			String tablet = appLogin().refreshToken();

			assertLoggedOut(phone);

			assertRefreshFailed(phone);
			rotate(tablet);
		}

		@Test
		@DisplayName("DB에 없는 토큰으로 로그아웃해도 204다")
		void unknownToken() throws Exception {
			assertLoggedOut("unknown-token-value");
		}

		@ParameterizedTest(name = "{0}")
		@ValueSource(strings = { "{}", "{\"refreshToken\":null}", "{\"refreshToken\":\"\"}" })
		@DisplayName("refreshToken이 없거나 빈 값이어도 로그아웃은 204다")
		void missingToken(String body) throws Exception {
			assertThat(postRaw(APP_LOGOUT, body).andReturn().getResponse().getStatus()).isEqualTo(204);
		}

		@Test
		@DisplayName("앱 토큰을 ODO_RT 쿠키로 웹 로그아웃에 보내면 204이지만 앱 로그인은 유지된다")
		void appTokenKeepsAppLogin() throws Exception {
			String app = appLogin().refreshToken();

			MockHttpServletResponse response = mockMvc
				.perform(post("/api/auth/logout").cookie(new Cookie(REFRESH_COOKIE, app)))
				.andReturn()
				.getResponse();

			assertThat(response.getStatus()).isEqualTo(204);
			rotate(app);
		}

		@Test
		@DisplayName("웹 토큰을 앱용 로그아웃에 보내면 204이지만 웹 로그인은 유지된다")
		void webTokenKeepsWebLogin() throws Exception {
			String app = appLogin().refreshToken();
			assertLoggedOut(app);
			assertRefreshFailed(app);
			String web = webToken();

			assertLoggedOut(web);

			assertThat(webRefresh(web).getStatus()).isEqualTo(200);
		}

	}

	@Nested
	@DisplayName("앱용 API의 Authorization 헤더")
	class IgnoresAuthorizationHeader {

		@Test
		@DisplayName("만료된 접근 토큰을 붙여 코드를 토큰으로 바꿔도 200이다")
		void exchangeWithExpiredAccessToken() throws Exception {
			String expired = expiredAccessToken();
			AppCode appCode = appCode();

			MockHttpServletResponse response = postWithBearer("/api/auth/app/token",
					"{\"code\":\"" + appCode.code() + "\",\"verifier\":\"" + appCode.verifier() + "\"}", expired);

			assertThat(response.getStatus()).isEqualTo(200);
			assertThat(AppRefreshIntegrationTest.<String>read(response, "$.refreshToken")).isNotBlank();
		}

		@Test
		@DisplayName("만료된 접근 토큰을 붙여 갱신해도 200과 새 접근 토큰을 받는다")
		void refreshWithExpiredAccessToken() throws Exception {
			String expired = expiredAccessToken();
			String token = appLogin().refreshToken();

			MockHttpServletResponse response = postWithBearer(APP_REFRESH,
					"{\"refreshToken\":\"" + token + "\"}", expired);

			assertThat(response.getStatus()).isEqualTo(200);
			assertThat(AppRefreshIntegrationTest.<String>read(response, "$.accessToken")).isNotBlank()
				.isNotEqualTo(expired);
		}

		@Test
		@DisplayName("만료된 접근 토큰을 붙여 로그아웃해도 204이고 로그아웃된다")
		void logoutWithExpiredAccessToken() throws Exception {
			String expired = expiredAccessToken();
			String token = appLogin().refreshToken();

			MockHttpServletResponse response = postWithBearer(APP_LOGOUT,
					"{\"refreshToken\":\"" + token + "\"}", expired);

			assertThat(response.getStatus()).isEqualTo(204);
			assertRefreshFailed(token);
		}

		private String expiredAccessToken() {
			String token = accessTokenIssuer.issue(TestAccounts.create(jdbc, "이전 사용자", clock.instant()));
			clock.advance(Duration.ofMinutes(31));
			return token;
		}

		private MockHttpServletResponse postWithBearer(String url, String body, String accessToken) throws Exception {
			return mockMvc
				.perform(post(url).header("Authorization", "Bearer " + accessToken)
					.contentType(MediaType.APPLICATION_JSON)
					.content(body))
				.andReturn()
				.getResponse();
		}

	}

	private ResultActions refresh(String token) throws Exception {
		return postJson(APP_REFRESH, Map.of("refreshToken", token));
	}

	/** 갱신에 성공해 새 갱신 토큰을 받는다. */
	private String rotate(String token) throws Exception {
		MockHttpServletResponse response = refresh(token).andReturn().getResponse();
		assertThat(response.getStatus()).isEqualTo(200);
		String newToken = read(response, "$.refreshToken");
		assertThat(newToken).isNotBlank();
		return newToken;
	}

	private void assertRefreshFailed(String token) throws Exception {
		assertError(refresh(token).andReturn().getResponse(), 401, "REFRESH_FAILED");
	}

	private void assertLoggedOut(String token) throws Exception {
		MockHttpServletResponse response = postJson(APP_LOGOUT, Map.of("refreshToken", token)).andReturn()
			.getResponse();
		assertThat(response.getStatus()).isEqualTo(204);
	}

	private String webToken() {
		return refreshTokenService.issueForNewLogin(TestAccounts.create(jdbc, "웹 사용자", clock.instant()));
	}

	private MockHttpServletResponse webRefresh(String token) throws Exception {
		return mockMvc.perform(post("/api/auth/refresh").cookie(new Cookie(REFRESH_COOKIE, token)))
			.andReturn()
			.getResponse();
	}

	private Object column(String token, String column) {
		return jdbc
			.queryForMap("SELECT " + column + " FROM refresh_token WHERE token_hash = ?", sha256Hex(token))
			.get(column);
	}

	private Instant usedAt(String token) {
		Timestamp usedAt = (Timestamp) column(token, "used_at");
		return usedAt == null ? null : usedAt.toInstant();
	}

	private Instant expiresAt(String token) {
		return ((Timestamp) column(token, "expires_at")).toInstant();
	}

}
