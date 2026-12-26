package com.odo.appversion.application;

import java.io.IOException;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.boot.context.properties.bind.Binder;
import org.springframework.boot.env.YamlPropertySourceLoader;
import org.springframework.core.env.StandardEnvironment;
import org.springframework.core.io.ClassPathResource;

import static org.assertj.core.api.Assertions.assertThatNoException;

/**
 * 다른 테스트는 버전 설정을 application-test.yaml에 고정해, 운영 설정의 실수(스토어 주소 없이 최소 빌드 번호를 올림 등)를 잡지 못한다.
 * 배포하기 전에 알 수 있게 운영 설정을 따로 읽어 본다. 값은 바뀔 수 있으므로 확인하지 않는다.
 */
class AppVersionOperationConfigTest {

	@Test
	@DisplayName("운영 설정(application.yaml)으로 서버를 켤 수 있다")
	void operationConfigIsValid() throws IOException {
		StandardEnvironment environment = new StandardEnvironment();
		new YamlPropertySourceLoader().load("application", new ClassPathResource("application.yaml"))
			.forEach(environment.getPropertySources()::addLast);
		assertThatNoException()
			.isThrownBy(() -> Binder.get(environment).bind("odo.app.version", AppVersionProperties.class).get());
	}

}
