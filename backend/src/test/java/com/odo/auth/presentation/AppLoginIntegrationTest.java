package com.odo.auth.presentation;

import java.sql.Timestamp;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;

import com.odo.auth.infrastructure.scheduling.RefreshTokenCleanupJob;
import com.odo.support.Concurrently;
import com.odo.support.DatabaseCleaner;
import com.odo.support.FakeKakaoIntegrationTest;
import com.odo.support.TestCookies;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.web.util.UriComponentsBuilder;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

/**
 * 앱 로그인의 시작, 카카오 콜백, 일회용 코드를 토큰으로 바꾸기. 15_MobileApp_spec.md의 "로그인 흐름".
 * 카카오의 토큰 주소와 사용자 정보 주소만 가짜 서버로 바꾸고 나머지는 HTTP로 이어서 확인한다.
 */
class AppLoginIntegrationTest extends FakeKakaoIntegrationTest {

	private static final String WEB = "http://localhost:5173";

	private static final String WEB_LOGIN_FAILED = WEB + "/login?error=login_failed";

	@Autowired
	RefreshTokenCleanupJob cleanupJob;

	@Nested
	@DisplayName("앱 로그인 시작")
	class Start {

		@Test
		@DisplayName("client=app과 43자 challenge로 시작하면 카카오로 보내고 OAuth 상태 쿠키를 발급하며 서버 세션을 만들지 않는다")
		void start() throws Exception {
			MockHttpServletRequestBuilder request = get("/oauth2/authorization/kakao").param("client", "app")
				.param("challenge", challengeOf(newVerifier()));

			var result = mockMvc.perform(request).andReturn();

			assertThat(result.getResponse().getStatus()).isEqualTo(302);
			assertThat(result.getResponse().getRedirectedUrl())
				.startsWith("https://kauth.kakao.com/oauth/authorize?");
			TestCookies.requireSetCookieHeader(result.getResponse(), OAUTH_COOKIE);
			assertThat(result.getRequest().getSession(false)).isNull();
		}

		@ParameterizedTest(name = "challenge = {0}")
		@NullSource
		@ValueSource(strings = {
				// 빈 값
				"",
				// 42자
				"E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-c",
				// 44자
				"E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cMa",
				// 43자이지만 base64url이 아닌 글자
				"E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw+cM",
				"E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw/cM",
				"E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-c=" })
		@DisplayName("challenge가 없거나 base64url 43자가 아니면 400이고 OAuth 상태 쿠키를 발급하지 않는다")
		void invalidChallenge(String challenge) throws Exception {
			startAppLogin(challengeOf(newVerifier()));
			MockHttpServletRequestBuilder request = get("/oauth2/authorization/kakao").param("client", "app");
			if (challenge != null) {
				request.param("challenge", challenge);
			}

			MockHttpServletResponse response = mockMvc.perform(request).andReturn().getResponse();

			assertThat(response.getStatus()).isEqualTo(400);
			assertThat(TestCookies.setCookieHeader(response, OAUTH_COOKIE)).isEmpty();
		}

	}

	@Nested
	@DisplayName("카카오 콜백")
	class Callback {

		@Test
		@DisplayName("앱 로그인에 성공하면 코드를 담아 앱 주소로 보내고, ODO_RT 쿠키와 갱신 토큰을 아직 만들지 않는다")
		void success() throws Exception {
			LoginStart start = startAppLogin(challengeOf(newVerifier()));

			MockHttpServletResponse response = callback(start);

			assertThat(codeOf(response)).isNotBlank();
			assertThat(TestCookies.setCookieHeader(response, REFRESH_COOKIE)).isEmpty();
			assertThat(count("refresh_token")).isZero();
		}

		@Test
		@DisplayName("사용자가 카카오에서 취소하면 앱 주소로 오류를 담아 보낸다")
		void userCancelled() throws Exception {
			LoginStart start = startAppLogin(challengeOf(newVerifier()));

			MockHttpServletResponse response = mockMvc
				.perform(get("/login/oauth2/code/kakao").param("error", "access_denied")
					.param("state", start.state())
					.cookie(start.cookie()))
				.andReturn()
				.getResponse();

			assertAppLoginFailed(response);
		}

		@Test
		@DisplayName("콜백의 state가 쿠키의 state와 다르면 앱 주소로 오류를 담아 보낸다")
		void stateMismatch() throws Exception {
			LoginStart start = startAppLogin(challengeOf(newVerifier()));

			MockHttpServletResponse response = callback(new LoginStart(start.cookie(), "attacker-state"));

			assertAppLoginFailed(response);
		}

		@Test
		@DisplayName("카카오 토큰 발급이 실패하면 앱 주소로 오류를 담아 보낸다")
		void kakaoTokenFails() throws Exception {
			KAKAO.failTokenEndpoint();
			LoginStart start = startAppLogin(challengeOf(newVerifier()));

			MockHttpServletResponse response = callback(start);

			assertThat(KAKAO.tokenRequests()).isOne();
			assertAppLoginFailed(response);
		}

		@Test
		@DisplayName("코드를 저장하다 DB 오류가 나도 앱 주소로 오류를 담아 보낸다")
		void codeStorageFails() throws Exception {
			LoginStart start = startAppLogin(challengeOf(newVerifier()));
			// 저장만 실패하게 하려고 테이블 이름을 잠시 바꾼다
			jdbc.execute("ALTER TABLE app_login_code RENAME TO app_login_code_hidden");
			try {
				assertAppLoginFailed(callback(start));
			}
			finally {
				jdbc.execute("ALTER TABLE app_login_code_hidden RENAME TO app_login_code");
			}
		}

		@Test
		@DisplayName("OAuth 상태 쿠키 없이 콜백이 오면 앱에서 시작했어도 웹의 로그인 실패 화면으로 보낸다")
		void missingCookie() throws Exception {
			LoginStart start = startAppLogin(challengeOf(newVerifier()));

			MockHttpServletResponse response = mockMvc
				.perform(get("/login/oauth2/code/kakao").param("code", "fake-kakao-code")
					.param("state", start.state()))
				.andReturn()
				.getResponse();

			assertThat(response.getRedirectedUrl()).isEqualTo(WEB_LOGIN_FAILED);
			assertThat(TestCookies.setCookieHeader(response, REFRESH_COOKIE)).isEmpty();
		}

		@Test
		@DisplayName("client 없이 시작한 웹 로그인은 지금처럼 프론트 주소로 보내고 ODO_RT 쿠키를 발급한다")
		void webLoginUnchanged() throws Exception {
			MockHttpServletResponse response = callback(startWebLogin("/invite/abc"));

			assertThat(response.getRedirectedUrl()).isEqualTo(WEB + "/welcome?next=%2Finvite%2Fabc");
			TestCookies.requireSetCookieHeader(response, REFRESH_COOKIE);
			assertThat(count("refresh_token")).isOne();
		}

		@Test
		@DisplayName("웹 로그인은 일회용 코드를 만들지 않는다")
		void webLoginCreatesNoCode() throws Exception {
			MockHttpServletResponse response = callback(startWebLogin("/invite/abc"));

			TestCookies.requireSetCookieHeader(response, REFRESH_COOKIE);
			assertThat(count("app_login_code")).isZero();
		}

		@ParameterizedTest(name = "redirect = {0}")
		@ValueSource(strings = { "https://evil.example/login", "evil.app://login", "//evil.example", "/invite/abc" })
		@DisplayName("앱 로그인은 요청의 redirect 값과 상관없이 정해진 앱 주소로만 보낸다")
		void fixedReturnAddress(String redirect) throws Exception {
			LoginStart start = loginStartOf(mockMvc
				.perform(get("/oauth2/authorization/kakao").param("client", "app")
					.param("challenge", challengeOf(newVerifier()))
					.param("redirect", redirect))
				.andReturn()
				.getResponse());

			MockHttpServletResponse response = callback(start);

			assertThat(response.getRedirectedUrl()).startsWith(APP_LOGIN_SUCCESS_PREFIX);
			assertThat(UriComponentsBuilder.fromUriString(response.getRedirectedUrl()).build().getQueryParams())
				.containsOnlyKeys("code");
		}

		private LoginStart startWebLogin(String redirect) throws Exception {
			return loginStartOf(mockMvc.perform(get("/oauth2/authorization/kakao").param("redirect", redirect))
				.andReturn()
				.getResponse());
		}

		private void assertAppLoginFailed(MockHttpServletResponse response) {
			assertThat(response.getStatus()).isEqualTo(302);
			assertThat(response.getRedirectedUrl()).isEqualTo(APP_LOGIN_FAILED);
			assertThat(TestCookies.setCookieHeader(response, REFRESH_COOKIE)).isEmpty();
		}

	}

	@Nested
	@DisplayName("코드를 토큰으로 바꾸기")
	class Exchange {

		@Test
		@DisplayName("맞는 코드와 verifier를 보내면 접근 토큰과 갱신 토큰을 본문으로 받고 ODO_RT 쿠키는 받지 않는다")
		void success() throws Exception {
			AppCode appCode = appCode();

			MockHttpServletResponse response = exchange(appCode.code(), appCode.verifier()).andReturn().getResponse();

			assertThat(response.getStatus()).isEqualTo(200);
			assertThat(AppLoginIntegrationTest.<Map<String, Object>>read(response, "$"))
				.containsOnlyKeys("accessToken", "expiresIn", "refreshToken", "newAccount");
			assertThat(AppLoginIntegrationTest.<Integer>read(response, "$.expiresIn")).isEqualTo(1800);
			assertThat(AppLoginIntegrationTest.<String>read(response, "$.refreshToken")).isNotBlank();
			assertThat(AppLoginIntegrationTest.<Boolean>read(response, "$.newAccount")).isTrue();
			assertThat(TestCookies.setCookieHeader(response, REFRESH_COOKIE)).isEmpty();

			String accessToken = read(response, "$.accessToken");
			MockHttpServletResponse me = mockMvc
				.perform(get("/api/me").header("Authorization", "Bearer " + accessToken))
				.andReturn()
				.getResponse();
			assertThat(me.getStatus()).isEqualTo(200);
			Number accountId = read(me, "$.id");
			assertThat(accountId.longValue())
				.isEqualTo(jdbc.queryForObject("SELECT id FROM account", Long.class));
		}

		@Test
		@DisplayName("처음 가입이면 newAccount가 true이고, 같은 카카오 사용자가 다시 로그인하면 false이며 계정은 하나다")
		void newAccountOnlyOnce() throws Exception {
			assertThat(appLogin().newAccount()).isTrue();

			assertThat(appLogin().newAccount()).isFalse();

			assertThat(count("account")).isOne();
		}

		@Test
		@DisplayName("이미 쓴 코드를 다시 보내면 401 APP_LOGIN_FAILED다")
		void usedCode() throws Exception {
			AppCode appCode = appCode();
			exchange(appCode.code(), appCode.verifier()).andExpect(result -> assertThat(result.getResponse()
				.getStatus()).isEqualTo(200));

			assertLoginFailed(exchange(appCode.code(), appCode.verifier()).andReturn().getResponse());

			assertThat(count("refresh_token")).isOne();
		}

		@Test
		@DisplayName("코드는 발급 뒤 59초에는 쓸 수 있고 61초에는 401 APP_LOGIN_FAILED다")
		void expiresAfterSixtySeconds() throws Exception {
			AppCode inTime = appCode();
			clock.advance(Duration.ofSeconds(59));
			assertThat(exchange(inTime.code(), inTime.verifier()).andReturn().getResponse().getStatus())
				.isEqualTo(200);

			AppCode late = appCode();
			clock.advance(Duration.ofSeconds(61));
			assertLoginFailed(exchange(late.code(), late.verifier()).andReturn().getResponse());
		}

		@Test
		@DisplayName("없는 코드는 401 APP_LOGIN_FAILED다")
		void unknownCode() throws Exception {
			appLogin();

			assertLoginFailed(exchange("unknown-code", newVerifier()).andReturn().getResponse());
		}

		@Test
		@DisplayName("verifier가 틀리면 401이고 그 코드는 버려져, 맞는 verifier로 다시 보내도 401이다")
		void wrongVerifierDiscardsCode() throws Exception {
			appLogin();
			AppCode appCode = appCode();

			assertLoginFailed(exchange(appCode.code(), newVerifier()).andReturn().getResponse());

			assertLoginFailed(exchange(appCode.code(), appCode.verifier()).andReturn().getResponse());
			assertThat(count("refresh_token")).isOne();
		}

		@Test
		@DisplayName("이미 씀, 만료, 없는 코드, 틀린 verifier는 응답 본문이 모두 같다")
		void sameFailureBody() throws Exception {
			AppCode used = appCode();
			assertThat(exchange(used.code(), used.verifier()).andReturn().getResponse().getStatus()).isEqualTo(200);
			AppCode expired = appCode();
			clock.advance(Duration.ofSeconds(61));
			AppCode wrong = appCode();

			List<MockHttpServletResponse> responses = List.of(
					exchange(used.code(), used.verifier()).andReturn().getResponse(),
					exchange(expired.code(), expired.verifier()).andReturn().getResponse(),
					exchange("unknown-code", newVerifier()).andReturn().getResponse(),
					exchange(wrong.code(), newVerifier()).andReturn().getResponse());

			for (MockHttpServletResponse response : responses) {
				assertLoginFailed(response);
			}
			List<String> bodies = new ArrayList<>();
			for (MockHttpServletResponse response : responses) {
				bodies.add(response.getContentAsString());
			}
			assertThat(bodies).containsOnly(bodies.getFirst());
		}

		static Stream<String> incompleteBodies() {
			return Stream.of("{}", "{\"code\":\"{code}\"}", "{\"verifier\":\"{verifier}\"}",
					"{\"code\":null,\"verifier\":\"{verifier}\"}", "{\"code\":\"\",\"verifier\":\"{verifier}\"}",
					"{\"code\":\"   \",\"verifier\":\"{verifier}\"}", "{\"code\":\"{code}\",\"verifier\":null}",
					"{\"code\":\"{code}\",\"verifier\":\"\"}", "{\"code\":\"{code}\",\"verifier\":\"   \"}");
		}

		@ParameterizedTest(name = "{0}")
		@MethodSource("incompleteBodies")
		@DisplayName("code나 verifier가 없거나 빈 값이면 400 INVALID_REQUEST다")
		void missingValues(String template) throws Exception {
			appLogin();
			AppCode appCode = appCode();
			String body = template.replace("{code}", appCode.code()).replace("{verifier}", appCode.verifier());

			assertError(postRaw("/api/auth/app/token", body).andReturn().getResponse(), 400, "INVALID_REQUEST");
		}

		@Test
		@DisplayName("같은 코드로 동시에 요청하면 하나만 성공하고 갱신 토큰은 하나만 생긴다")
		void concurrentExchange() throws Exception {
			for (int round = 0; round < 10; round++) {
				DatabaseCleaner.clean(jdbc);
				AppCode appCode = appCode();

				List<MockHttpServletResponse> responses = Concurrently.run(4,
						() -> exchange(appCode.code(), appCode.verifier()));

				assertThat(Concurrently.statuses(responses)).as("round %d", round)
					.containsExactlyInAnyOrder(200, 401, 401, 401);
				for (MockHttpServletResponse response : responses) {
					if (response.getStatus() == 401) {
						assertLoginFailed(response);
					}
				}
				assertThat(count("refresh_token")).as("round %d", round).isOne();
			}
		}

		private void assertLoginFailed(MockHttpServletResponse response) throws Exception {
			assertError(response, 401, "APP_LOGIN_FAILED");
			assertThat(TestCookies.setCookieHeader(response, REFRESH_COOKIE)).isEmpty();
		}

	}

	@Nested
	@DisplayName("저장")
	class Storage {

		@Test
		@DisplayName("DB에는 코드의 SHA-256 해시와 challenge만 저장되고, 만료는 60초 뒤다")
		void codeHashOnly() throws Exception {
			AppCode appCode = appCode();

			Map<String, Object> row = jdbc.queryForMap(
					"SELECT code_hash, code_challenge, new_account, expires_at FROM app_login_code");

			assertThat(row.get("code_hash")).isEqualTo(sha256Hex(appCode.code()));
			assertThat(row.get("code_challenge")).isEqualTo(challengeOf(appCode.verifier()));
			assertThat(row.get("new_account")).isEqualTo(true);
			assertThat(((Timestamp) row.get("expires_at")).toInstant())
				.isEqualTo(clock.instant().plus(Duration.ofSeconds(60)));
			assertThat(rowsAsText("app_login_code")).doesNotContain(appCode.code(), appCode.verifier());
		}

		@Test
		@DisplayName("DB에는 코드와 갱신 토큰의 원문이 없고, 갱신 토큰은 SHA-256 해시의 APP 토큰으로 저장된다")
		void refreshTokenHashOnly() throws Exception {
			AppCode appCode = appCode();
			String refreshToken = read(exchange(appCode.code(), appCode.verifier()).andReturn().getResponse(),
					"$.refreshToken");

			Map<String, Object> row = jdbc.queryForMap("SELECT token_hash, client, parent_id FROM refresh_token");

			assertThat(row.get("token_hash")).isEqualTo(sha256Hex(refreshToken));
			assertThat(row.get("client")).isEqualTo("APP");
			assertThat(row.get("parent_id")).isNull();
			assertThat(rowsAsText("refresh_token")).doesNotContain(refreshToken, appCode.code());
			assertThat(rowsAsText("app_login_code")).doesNotContain(refreshToken, appCode.code());
		}

		@Test
		@DisplayName("하루 한 번의 만료 행 정리는 만료된 코드만 지운다")
		void cleanup() throws Exception {
			appCode();
			clock.advance(Duration.ofSeconds(61));
			AppCode fresh = appCode();
			assertThat(count("app_login_code")).isEqualTo(2);

			cleanupJob.deleteExpired();

			assertThat(count("app_login_code")).isOne();
			assertThat(exchange(fresh.code(), fresh.verifier()).andReturn().getResponse().getStatus()).isEqualTo(200);
		}

		private String rowsAsText(String table) {
			return String.join("\n",
					jdbc.queryForList("SELECT t::text FROM " + table + " t", String.class));
		}

	}

}
