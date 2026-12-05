package com.odo.support;

import java.util.List;
import java.util.Queue;
import java.util.concurrent.ConcurrentLinkedQueue;

import io.micrometer.observation.Observation;
import io.micrometer.observation.ObservationHandler;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;

/**
 * 끝난 관찰(Observation)의 이름을 모은다. 추적 구간은 관찰에서 만들어지므로, 어떤 구간이 생기는지 여기서 본다.
 * 컨텍스트마다 따로 모은다.
 */
public class ObservationNames implements ObservationHandler<Observation.Context> {

	private final Queue<String> stopped = new ConcurrentLinkedQueue<>();

	@Override
	public void onStop(Observation.Context context) {
		stopped.add(context.getName());
	}

	@Override
	public boolean supportsContext(Observation.Context context) {
		return true;
	}

	public List<String> stopped() {
		return List.copyOf(stopped);
	}

	public void clear() {
		stopped.clear();
	}

	@TestConfiguration(proxyBeanMethods = false)
	public static class Config {

		@Bean
		ObservationNames observationNames() {
			return new ObservationNames();
		}

	}

}
