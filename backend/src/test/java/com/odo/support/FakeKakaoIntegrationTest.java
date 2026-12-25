package com.odo.support;

import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Map;

import com.jayway.jsonpath.JsonPath;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.web.util.UriComponentsBuilder;
import tools.jackson.databind.json.JsonMapper;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * 가짜 카카오 서버를 쓰는 통합 테스트의 공통 준비와 앱 로그인 단계.
 * 하위 클래스가 같은 구성을 써서 Spring 컨텍스트는 하나만 더 뜬다.
 */
@IntegrationTest
public abstract class FakeKakaoIntegrationTest {

	protected static final FakeKakaoServer KAKAO = new FakeKakaoServer();

	protected static final String APP_LOGIN_SUCCESS_PREFIX = "site.odostudio.app://login?code=";

	protected static final String APP_LOGIN_FAILED = "site.odostudio.app://login?error=login_failed";

	protected static final String OAUTH_COOKIE = "ODO_OAUTH";

	protected static final String REFRESH_COOKIE = "ODO_RT";

	private static final JsonMapper JSON = JsonMapper.builder().build();

	private static final SecureRandom RANDOM = new SecureRandom();

	@DynamicPropertySource
	static void fakeKakao(DynamicPropertyRegistry registry) {
		registry.add("spring.security.oauth2.client.provider.kakao.token-uri",
				() -> KAKAO.url(FakeKakaoServer.TOKEN_PATH));
		registry.add("spring.security.oauth2.client.provider.kakao.user-info-uri",
				() -> KAKAO.url(FakeKakaoServer.USER_INFO_PATH));
	}

	@Autowired
	protected MockMvc mockMvc;

	@Autowired
	protected JdbcTemplate jdbc;

	@Autowired
	protected MutableClock clock;

	@BeforeEach
	void resetState() {
		DatabaseCleaner.clean(jdbc);
		clock.reset();
		KAKAO.reset();
	}

	/** 로그인을 시작해 발급된 OAuth 상태 쿠키와, 카카오로 보낸 state */
	public record LoginStart(
			Cookie cookie,
			String state) {
	}

	/** 앱으로 돌아온 일회용 코드와 그 코드를 바꿀 때 필요한 verifier */
	public record AppCode(
			String code,
			String verifier) {
	}

	public record AppTokens(
			String accessToken,
			String refreshToken,
			boolean newAccount) {
	}

	/** 32바이트를 base64url로 바꾼 43자 */
	protected static String newVerifier() {
		byte[] bytes = new byte[32];
		RANDOM.nextBytes(bytes);
		return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
	}

	protected static String challengeOf(String verifier) {
		return Base64.getUrlEncoder()
			.withoutPadding()
			.encodeToString(sha256(verifier.getBytes(StandardCharsets.US_ASCII)));
	}

	protected static String sha256Hex(String value) {
		return HexFormat.of().formatHex(sha256(value.getBytes(StandardCharsets.UTF_8)));
	}

	private static byte[] sha256(byte[] value) {
		try {
			return MessageDigest.getInstance("SHA-256").digest(value);
		}
		catch (NoSuchAlgorithmException ex) {
			throw new IllegalStateException(ex);
		}
	}

	protected LoginStart startAppLogin(String challenge) throws Exception {
		return loginStartOf(mockMvc
			.perform(get("/oauth2/authorization/kakao").param("client", "app").param("challenge", challenge))
			.andReturn()
			.getResponse());
	}

	protected LoginStart loginStartOf(MockHttpServletResponse response) {
		assertThat(response.getStatus()).isEqualTo(302);
		// 쿼리 값은 인코딩된 채로 나온다. state 끝의 '='를 되돌려야 콜백의 state 확인을 통과한다
		String state = URLDecoder.decode(UriComponentsBuilder.fromUriString(response.getRedirectedUrl())
			.build()
			.getQueryParams()
			.getFirst("state"), StandardCharsets.UTF_8);
		String setCookie = TestCookies.requireSetCookieHeader(response, OAUTH_COOKIE);
		return new LoginStart(new Cookie(OAUTH_COOKIE, TestCookies.value(setCookie)), state);
	}

	/** 카카오 동의를 마치고 돌아온 콜백 */
	protected MockHttpServletResponse callback(LoginStart start) throws Exception {
		return mockMvc
			.perform(get("/login/oauth2/code/kakao").param("code", "fake-kakao-code")
				.param("state", start.state())
				.cookie(start.cookie()))
			.andReturn()
			.getResponse();
	}

	protected static String codeOf(MockHttpServletResponse callbackResponse) {
		assertThat(callbackResponse.getStatus()).isEqualTo(302);
		String location = callbackResponse.getRedirectedUrl();
		assertThat(location).startsWith(APP_LOGIN_SUCCESS_PREFIX);
		String code = location.substring(APP_LOGIN_SUCCESS_PREFIX.length());
		assertThat(code).isNotBlank().doesNotContain("&", "#");
		return URLDecoder.decode(code, StandardCharsets.UTF_8);
	}

	/** 앱 로그인을 시작해 일회용 코드를 받기까지 */
	protected AppCode appCode() throws Exception {
		String verifier = newVerifier();
		LoginStart start = startAppLogin(challengeOf(verifier));
		return new AppCode(codeOf(callback(start)), verifier);
	}

	protected ResultActions exchange(String code, String verifier) throws Exception {
		return postJson("/api/auth/app/token", Map.of("code", code, "verifier", verifier));
	}

	/** 앱 로그인을 시작해 토큰을 받기까지 */
	protected AppTokens appLogin() throws Exception {
		AppCode appCode = appCode();
		MockHttpServletResponse response = exchange(appCode.code(), appCode.verifier()).andReturn().getResponse();
		assertThat(response.getStatus()).isEqualTo(200);
		return new AppTokens(read(response, "$.accessToken"), read(response, "$.refreshToken"),
				read(response, "$.newAccount"));
	}

	protected ResultActions postJson(String url, Map<String, ?> body) throws Exception {
		return postRaw(url, JSON.writeValueAsString(body));
	}

	protected ResultActions postRaw(String url, String body) throws Exception {
		return mockMvc.perform(post(url).contentType(MediaType.APPLICATION_JSON).content(body));
	}

	protected static <T> T read(MockHttpServletResponse response, String path) throws Exception {
		return JsonPath.read(response.getContentAsString(StandardCharsets.UTF_8), path);
	}

	protected static void assertError(MockHttpServletResponse response, int status, String code) throws Exception {
		assertThat(response.getStatus()).isEqualTo(status);
		assertThat(FakeKakaoIntegrationTest.<String>read(response, "$.code")).isEqualTo(code);
	}

	protected int count(String table) {
		return jdbc.queryForObject("SELECT count(*) FROM " + table, Integer.class);
	}

}
