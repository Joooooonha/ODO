package com.odo.operations;

import java.net.URI;
import java.net.URLDecoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Arrays;
import java.util.Map;
import java.util.stream.Collectors;

import com.odo.TestcontainersConfiguration;
import com.odo.auth.application.AccessTokenIssuer;
import com.odo.support.TestClockConfiguration;
import com.odo.support.TestStorageConfiguration;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.core.env.Environment;
import org.springframework.test.context.ActiveProfiles;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 운영 배포에 필요한 앱 쪽 준비. 14_Infra_spec.md의 "백엔드 적용: 헬스 체크와 프록시 헤더".
 * 실제 포트로 앱을 띄워 HttpClient로 부른다. 프록시 헤더는 Tomcat(RemoteIpValve)이 읽으므로 MockMvc를 거치지 않는다.
 * 관리용 포트는 무작위로 띄운다(운영은 8081).
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = "management.server.port=0")
@ActiveProfiles("test")
@Import({ TestcontainersConfiguration.class, TestClockConfiguration.class, TestStorageConfiguration.class })
class OperationsIntegrationTest {

	private static final HttpClient HTTP = HttpClient.newBuilder()
		.followRedirects(HttpClient.Redirect.NEVER)
		.connectTimeout(Duration.ofSeconds(5))
		.build();

	@LocalServerPort
	int port;

	@Autowired
	Environment environment;

	@Autowired
	AccessTokenIssuer accessTokenIssuer;

	@Nested
	@DisplayName("헬스 체크")
	class Health {

		@Test
		@DisplayName("관리용 포트의 생존 확인과 준비 확인이 로그인 없이 200과 UP을 준다")
		void probesAreUp() throws Exception {
			for (String probe : new String[] { "liveness", "readiness" }) {
				HttpResponse<String> response = get(management("/actuator/health/" + probe), Map.of());

				assertThat(response.statusCode()).as(probe).isEqualTo(200);
				assertThat(response.body()).as(probe).isEqualToIgnoringWhitespace("{\"status\":\"UP\"}");
			}
		}

		@Test
		@DisplayName("관리용 포트의 전체 상태에 구성 요소(DB 등)가 드러나지 않는다")
		void hidesComponents() throws Exception {
			HttpResponse<String> response = get(management("/actuator/health"), Map.of());

			assertThat(response.statusCode()).isEqualTo(200);
			assertThat(response.body()).contains("\"status\":\"UP\"").doesNotContain("components").doesNotContain("db");
		}

		@Test
		@DisplayName("관리용 포트의 그 밖의 actuator 주소는 열지 않는다")
		void otherEndpointsAreClosed() throws Exception {
			for (String path : new String[] { "/actuator", "/actuator/env", "/actuator/info", "/actuator/beans" }) {
				assertThat(get(management(path), Map.of()).statusCode()).as(path).isEqualTo(404);
			}
		}

		@Test
		@DisplayName("앱 포트에는 actuator가 없다")
		void notOnApplicationPort() throws Exception {
			HttpResponse<String> response = get(application("/actuator/health/liveness"),
					Map.of("Authorization", "Bearer " + accessTokenIssuer.issue(1L)));

			assertThat(response.statusCode()).isEqualTo(404);
		}

	}

	@Nested
	@DisplayName("프록시 헤더")
	class ForwardedHeaders {

		@Test
		@DisplayName("X-Forwarded-Proto와 X-Forwarded-Host로 카카오 리다이렉트 주소를 공개 주소로 만든다")
		void buildsPublicRedirectUri() throws Exception {
			String redirectUri = kakaoRedirectUri(
					Map.of("X-Forwarded-Proto", "https", "X-Forwarded-Host", "odostudio.site"));

			assertThat(redirectUri).isEqualTo("https://odostudio.site/login/oauth2/code/kakao");
		}

		@Test
		@DisplayName("X-Forwarded-Port: 80이 와도 https의 기본 포트로 만든다")
		void ignoresForwardedPort() throws Exception {
			String redirectUri = kakaoRedirectUri(Map.of("X-Forwarded-Proto", "https", "X-Forwarded-Host",
					"odostudio.site", "X-Forwarded-Port", "80"));

			assertThat(redirectUri).isEqualTo("https://odostudio.site/login/oauth2/code/kakao");
		}

		@Test
		@DisplayName("헤더가 없으면 요청 주소 그대로 만든다")
		void withoutHeadersUsesRequestAddress() throws Exception {
			String redirectUri = kakaoRedirectUri(Map.of());

			assertThat(redirectUri).isEqualTo("http://localhost:" + port + "/login/oauth2/code/kakao");
		}

		/** 카카오 로그인을 시작해 카카오로 보내는 주소(Location)의 redirect_uri를 꺼낸다. */
		private String kakaoRedirectUri(Map<String, String> headers) throws Exception {
			HttpResponse<String> response = get(application("/oauth2/authorization/kakao"), headers);

			assertThat(response.statusCode()).isEqualTo(302);
			URI location = URI.create(response.headers().firstValue("Location").orElseThrow());
			assertThat(location.getHost()).isEqualTo("kauth.kakao.com");
			Map<String, String> query = Arrays.stream(location.getRawQuery().split("&"))
				.map(pair -> pair.split("=", 2))
				.collect(Collectors.toMap(pair -> pair[0],
						pair -> URLDecoder.decode(pair.length > 1 ? pair[1] : "", StandardCharsets.UTF_8)));
			return query.get("redirect_uri");
		}

	}

	private URI application(String path) {
		return URI.create("http://localhost:" + port + path);
	}

	/** 관리용 포트가 앱 포트와 따로 떠야 local.management.port가 생긴다. */
	private URI management(String path) {
		String managementPort = environment.getProperty("local.management.port");
		assertThat(managementPort).as("관리용 포트가 앱 포트와 따로 떠야 한다").isNotNull();
		return URI.create("http://localhost:" + managementPort + path);
	}

	private static HttpResponse<String> get(URI uri, Map<String, String> headers) throws Exception {
		HttpRequest.Builder request = HttpRequest.newBuilder(uri).timeout(Duration.ofSeconds(10)).GET();
		headers.forEach(request::header);
		return HTTP.send(request.build(), HttpResponse.BodyHandlers.ofString());
	}

}
