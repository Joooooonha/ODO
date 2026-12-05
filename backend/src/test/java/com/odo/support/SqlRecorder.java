package com.odo.support;

import java.sql.Connection;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;

import javax.sql.DataSource;

import net.ttddyy.dsproxy.support.ProxyDataSourceBuilder;
import org.springframework.beans.factory.config.BeanPostProcessor;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;

/**
 * 지금 스레드가 DB에 보낸 문장과 커밋, 롤백을 순서대로 적는다. MockMvc 요청은 테스트 스레드에서 처리되므로 요청 하나의
 * DB 왕복을 볼 수 있다. 08_PracticeVideo_spec.md의 "한 문장 쓰기 (통합)".
 */
public final class SqlRecorder {

	/** 트랜잭션 없이 보낸 문장. 실행이 곧 커밋이라 커밋을 따로 보내지 않는다. */
	public static final String AUTOCOMMIT_STATEMENT = "문장(자동 커밋)";

	/** 트랜잭션 안에서 보낸 문장. */
	public static final String TRANSACTION_STATEMENT = "문장(트랜잭션)";

	public static final String COMMIT = "commit";

	private static final ThreadLocal<List<String>> EVENTS = new ThreadLocal<>();

	private SqlRecorder() {
	}

	/** action을 실행하는 동안 이 스레드가 DB에 보낸 것. */
	public static List<String> record(Callable<?> action) throws Exception {
		List<String> events = new ArrayList<>();
		EVENTS.set(events);
		try {
			action.call();
		}
		finally {
			EVENTS.remove();
		}
		return events;
	}

	private static void add(String event) {
		List<String> events = EVENTS.get();
		if (events != null) {
			events.add(event);
		}
	}

	/** 앱의 DataSource를 적는 프록시로 감싼다. 이 구성을 @Import한 테스트에만 걸린다. */
	@TestConfiguration(proxyBeanMethods = false)
	public static class Config {

		@Bean
		static BeanPostProcessor sqlRecordingDataSource() {
			return new BeanPostProcessor() {

				@Override
				public Object postProcessAfterInitialization(Object bean, String beanName) {
					if (!(bean instanceof DataSource dataSource) || !"dataSource".equals(beanName)) {
						return bean;
					}
					return ProxyDataSourceBuilder.create(dataSource).afterQuery((execution, queries) -> {
						try {
							add(execution.getStatement().getConnection().getAutoCommit() ? AUTOCOMMIT_STATEMENT
									: TRANSACTION_STATEMENT);
						}
						catch (SQLException ex) {
							throw new IllegalStateException(ex);
						}
					}).afterMethod(execution -> {
						String method = execution.getMethod().getName();
						if (execution.getTarget() instanceof Connection
								&& (method.equals(COMMIT) || method.equals("rollback"))) {
							add(method);
						}
					}).build();
				}

			};
		}

	}

}
