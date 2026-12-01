package com.odo.common.time;

import java.time.Duration;
import java.util.ArrayDeque;
import java.util.Deque;

import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 서버 시계 차이 지표(S3). 13_LoadTest_spec.md의 "백엔드 적용: 계측"의 "직접 만드는 지표", 테스트 10.
 * 실제 SNTP 통신 대신 차례로 값을 돌려주는 가짜 시간 소스를 쓴다.
 */
class ClockOffsetMetricsTest {

	private static final Duration INTERVAL = Duration.ofSeconds(30);

	/** 넣어 둔 차이를 차례로 돌려준다. */
	private static final class QueuedSource implements SntpTimeSource {

		private final Deque<Duration> offsets = new ArrayDeque<>();

		@Override
		public Duration measureOffset(String host) {
			return offsets.removeFirst();
		}

	}

	@Test
	@DisplayName("10. 시계를 재면 시계 차이 값(초)이 그 값으로 바뀐다")
	void gaugeFollowsLastOffset() {
		MeterRegistry registry = new SimpleMeterRegistry();
		QueuedSource source = new QueuedSource();
		ClockOffsetMonitor monitor = new ClockOffsetMonitor(source,
				new ClockProperties("time.example.test", INTERVAL), registry);

		source.offsets.add(Duration.ofMillis(3));
		monitor.check();
		assertThat(registry.get("odo.clock.offset").gauge().value()).isEqualTo(0.003);

		source.offsets.add(Duration.ofNanos(-250_000));
		monitor.check();
		assertThat(registry.get("odo.clock.offset").gauge().value()).isEqualTo(-0.00025);
	}

}
