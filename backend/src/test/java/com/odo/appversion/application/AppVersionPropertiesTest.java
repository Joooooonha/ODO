package com.odo.appversion.application;

import com.odo.appversion.application.AppVersionProperties.PlatformVersion;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalStateException;

/**
 * 잘못된 설정으로 모든 앱을 막지 않게, 서버를 켤 때 확인한다(15_MobileApp_spec.md "오래된 앱 버전").
 */
class AppVersionPropertiesTest {

	private static final String STORE = "https://apps.apple.com/app/id1234567890";

	private static final PlatformVersion VALID = new PlatformVersion(1, STORE);

	@ParameterizedTest(name = "[{0}]")
	@ValueSource(strings = { "", " " })
	@DisplayName("최소 빌드 번호가 1이면 스토어 주소가 없어도 되고, 빈 값은 없는 것으로 본다")
	void storeUrlNotReady(String blank) {
		assertThat(new PlatformVersion(1, blank).storeUrl()).isNull();
		assertThat(new PlatformVersion(1, null).storeUrl()).isNull();
	}

	@Test
	@DisplayName("스토어 주소 없이 최소 빌드 번호를 올리면 켜지지 않는다")
	void blockedWithoutStoreUrl() {
		assertThatIllegalStateException().isThrownBy(() -> new PlatformVersion(2, null));
		assertThatIllegalStateException().isThrownBy(() -> new PlatformVersion(2, " "));
		assertThat(new PlatformVersion(2, STORE).minimumBuild()).isEqualTo(2);
	}

	@ParameterizedTest(name = "{0}")
	@ValueSource(ints = { 0, -1 })
	@DisplayName("최소 빌드 번호가 1보다 작으면(적지 않은 경우 포함) 켜지지 않는다")
	void minimumBuildTooSmall(int minimumBuild) {
		assertThatIllegalStateException().isThrownBy(() -> new PlatformVersion(minimumBuild, STORE));
	}

	@ParameterizedTest(name = "{0}")
	@ValueSource(strings = { "http://apps.apple.com/app/id1", "javascript:alert(1)", "apps.apple.com/app/id1" })
	@DisplayName("스토어 주소가 https가 아니면 켜지지 않는다")
	void storeUrlNotHttps(String storeUrl) {
		assertThatIllegalStateException().isThrownBy(() -> new PlatformVersion(1, storeUrl));
	}

	@Test
	@DisplayName("한 플랫폼의 설정이 통째로 없으면 켜지지 않는다")
	void missingPlatform() {
		assertThatIllegalStateException().isThrownBy(() -> new AppVersionProperties(null, VALID));
		assertThatIllegalStateException().isThrownBy(() -> new AppVersionProperties(VALID, null));
	}

}
