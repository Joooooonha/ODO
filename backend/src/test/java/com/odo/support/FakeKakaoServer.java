package com.odo.support;

import java.io.IOException;
import java.io.OutputStream;
import java.io.UncheckedIOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import tools.jackson.databind.json.JsonMapper;

/**
 * 카카오의 토큰 주소와 사용자 정보 주소를 대신하는 로컬 HTTP 서버.
 * 로그인 시작부터 콜백까지를 실제 카카오 없이 이어서 확인한다. 카카오 인가 화면은 부르지 않는다.
 */
public final class FakeKakaoServer {

	public static final String TOKEN_PATH = "/oauth/token";

	public static final String USER_INFO_PATH = "/v2/user/me";

	private static final String ACCESS_TOKEN = "fake-kakao-access-token";

	private static final JsonMapper JSON = JsonMapper.builder().build();

	private final HttpServer server;

	private final AtomicInteger tokenRequests = new AtomicInteger();

	private volatile long userId;

	private volatile String nickname;

	private volatile boolean tokenFails;

	public FakeKakaoServer() {
		try {
			server = HttpServer.create(new InetSocketAddress(InetAddress.getByName("127.0.0.1"), 0), 0);
		}
		catch (IOException ex) {
			throw new UncheckedIOException(ex);
		}
		server.createContext(TOKEN_PATH, this::token);
		server.createContext(USER_INFO_PATH, this::userInfo);
		server.start();
		reset();
	}

	public String url(String path) {
		return "http://127.0.0.1:" + server.getAddress().getPort() + path;
	}

	public void reset() {
		nextUser(1001L, "박준하");
		tokenFails = false;
		tokenRequests.set(0);
	}

	/** 다음 로그인에서 카카오가 알려 줄 사용자. */
	public void nextUser(long id, String name) {
		userId = id;
		nickname = name;
	}

	public void failTokenEndpoint() {
		tokenFails = true;
	}

	public int tokenRequests() {
		return tokenRequests.get();
	}

	private void token(HttpExchange exchange) throws IOException {
		exchange.getRequestBody().readAllBytes();
		tokenRequests.incrementAndGet();
		if (tokenFails) {
			respond(exchange, 400, Map.of("error", "invalid_grant"));
			return;
		}
		respond(exchange, 200, Map.of("access_token", ACCESS_TOKEN, "token_type", "bearer", "expires_in", 21599));
	}

	private void userInfo(HttpExchange exchange) throws IOException {
		exchange.getRequestBody().readAllBytes();
		if (!("Bearer " + ACCESS_TOKEN).equals(exchange.getRequestHeaders().getFirst("Authorization"))) {
			respond(exchange, 401, Map.of("msg", "invalid token"));
			return;
		}
		respond(exchange, 200,
				Map.of("id", userId, "kakao_account", Map.of("profile", Map.of("nickname", nickname))));
	}

	private static void respond(HttpExchange exchange, int status, Map<String, ?> body) throws IOException {
		byte[] bytes = JSON.writeValueAsString(body).getBytes(StandardCharsets.UTF_8);
		exchange.getResponseHeaders().add("Content-Type", "application/json;charset=UTF-8");
		exchange.sendResponseHeaders(status, bytes.length);
		try (OutputStream out = exchange.getResponseBody()) {
			out.write(bytes);
		}
	}

}
