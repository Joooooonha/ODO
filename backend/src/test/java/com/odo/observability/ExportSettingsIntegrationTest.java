package com.odo.observability;

import java.util.ArrayList;
import java.util.Collection;
import java.util.List;

import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.Appender;
import com.odo.support.IntegrationTest;
import io.micrometer.core.instrument.MeterRegistry;
import io.opentelemetry.instrumentation.logback.appender.v1_0.OpenTelemetryAppender;
import io.opentelemetry.sdk.logs.export.LogRecordExporter;
import io.opentelemetry.sdk.trace.export.SpanExporter;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.micrometer.metrics.test.autoconfigure.AutoConfigureMetrics;
import org.springframework.boot.micrometer.tracing.test.autoconfigure.AutoConfigureTracing;
import org.springframework.context.ApplicationContext;
import org.springframework.test.context.TestPropertySource;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 보내기 켜고 끄기와 Logback 출력구. 13_LoadTest_spec.md의 "백엔드 적용: 계측"의 "설정"과 "로그", 테스트 6, 8.
 * 테스트는 기본으로 보내기를 막으므로(@SpringBootTest) @AutoConfigureMetrics, @AutoConfigureTracing으로 풀어 둔다.
 * 그래야 보내기가 없는 이유가 테스트 기본값이 아니라 ODO_OTLP_ENABLED라는 것을 확인할 수 있다.
 */
@IntegrationTest
@AutoConfigureMetrics
@AutoConfigureTracing
class ExportSettingsIntegrationTest {

	/** OtlpMeterRegistry, OtlpHttpSpanExporter, OtlpHttpLogRecordExporter 등. 이름으로 가려 OTLP 구현 클래스에 직접 기대지 않는다. */
	private static boolean isOtlp(Object bean) {
		return bean.getClass().getSimpleName().startsWith("Otlp");
	}

	private static List<Object> otlpExporters(ApplicationContext context) {
		List<Object> found = new ArrayList<>();
		found.addAll(otlpOnly(context.getBeansOfType(MeterRegistry.class).values()));
		found.addAll(otlpOnly(context.getBeansOfType(SpanExporter.class).values()));
		found.addAll(otlpOnly(context.getBeansOfType(LogRecordExporter.class).values()));
		return found;
	}

	private static List<Object> otlpOnly(Collection<?> beans) {
		return beans.stream().filter(ExportSettingsIntegrationTest::isOtlp).map(Object.class::cast).toList();
	}

	@Nested
	@DisplayName("ODO_OTLP_ENABLED가 없을 때(기본값 false)")
	class Disabled {

		@Autowired
		ApplicationContext context;

		@Autowired
		MeterRegistry meterRegistry;

		@Test
		@DisplayName("6. OTLP 보내기가 없고, 앱은 주소 없이도 뜬다")
		void noOtlpExport() {
			assertThat(otlpExporters(context)).isEmpty();
			assertThat(isOtlp(meterRegistry)).as(meterRegistry.getClass().getName()).isFalse();
		}

		@Test
		@DisplayName("8. Logback에 OTel 출력구가 꽂혀 있다")
		void otelAppenderAttached() {
			Logger root = (Logger) LoggerFactory.getLogger(org.slf4j.Logger.ROOT_LOGGER_NAME);
			List<Appender<ILoggingEvent>> appenders = new ArrayList<>();
			root.iteratorForAppenders().forEachRemaining(appenders::add);

			assertThat(appenders).hasAtLeastOneElementOfType(OpenTelemetryAppender.class);
		}

	}

	@Nested
	@DisplayName("ODO_OTLP_ENABLED=true일 때")
	@TestPropertySource(properties = { "ODO_OTLP_ENABLED=true", "ODO_OTLP_ENDPOINT=http://localhost:9/otlp",
			"ODO_OTLP_AUTHORIZATION=Basic dGVzdDp0ZXN0" })
	class Enabled {

		@Autowired
		ApplicationContext context;

		@Test
		@DisplayName("6. 지표, 추적, 로그의 OTLP 보내기가 모두 생긴다")
		void otlpExportForAllSignals() {
			assertThat(otlpOnly(context.getBeansOfType(MeterRegistry.class).values())).hasSize(1);
			assertThat(otlpOnly(context.getBeansOfType(SpanExporter.class).values())).hasSize(1);
			assertThat(otlpOnly(context.getBeansOfType(LogRecordExporter.class).values())).hasSize(1);
		}

	}

}
