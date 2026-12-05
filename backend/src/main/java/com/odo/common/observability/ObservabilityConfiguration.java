package com.odo.common.observability;

import java.util.regex.Pattern;

import io.micrometer.core.instrument.config.MeterFilter;
import io.opentelemetry.api.OpenTelemetry;
import io.opentelemetry.instrumentation.logback.appender.v1_0.OpenTelemetryAppender;
import org.springframework.beans.factory.InitializingBean;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.config.observation.SecurityObservationSettings;

/**
 * 계측 구성. 13_LoadTest_spec.md의 "백엔드 적용: 계측".
 * 보내기 설정(주소, 간격, 구간)은 application.yaml에 있고, 여기에는 설정만으로 할 수 없는 것만 둔다.
 */
@Configuration(proxyBeanMethods = false)
public class ObservabilityConfiguration {

	/** datasource-micrometer가 관찰에서 만드는 지표. Boot의 연결 풀 지표(jdbc.connections.*)는 이름이 달라 걸리지 않는다. */
	private static final Pattern JDBC_OBSERVATION_METRICS = Pattern.compile("jdbc\\.(connection|query|result-set)(\\..*)?");

	/**
	 * 쿼리 지표를 막는다. 추적 구간은 그대로 만든다. 쿼리 종류마다 시계열이 생겨 무료 한도를 넘을 수 있고,
	 * 쿼리별 통계는 pg_stat_statements로 본다.
	 */
	@Bean
	MeterFilter denyJdbcObservationMetrics() {
		return MeterFilter.deny(id -> JDBC_OBSERVATION_METRICS.matcher(id.getName()).matches());
	}

	/**
	 * 보안 관측을 끈다(odo.observability.security-observation=false). 이 빈이 없으면 Spring Security는 요청, 인증, 인가를
	 * 모두 관측한다. HTTP 요청의 관측과 지표는 남는다.
	 */
	@Bean
	@ConditionalOnProperty(name = "odo.observability.security-observation", havingValue = "false")
	SecurityObservationSettings noSecurityObservations() {
		return SecurityObservationSettings.noObservations();
	}

	/** Logback의 OTEL 출력구(logback-spring.xml)에 OpenTelemetry를 넘긴다. Boot는 이 연결을 하지 않는다. */
	@Bean
	InitializingBean openTelemetryAppenderInstaller(OpenTelemetry openTelemetry) {
		return () -> OpenTelemetryAppender.install(openTelemetry);
	}

}
