package com.odo.appversion.presentation;

import com.odo.appversion.application.AppVersionProperties;
import com.odo.appversion.application.AppVersionProperties.PlatformVersion;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.test.json.JsonCompareMode;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * 최소 빌드 번호를 올렸을 때의 판단. 운영 설정은 아직 1이라, 여기서는 아이폰 3, 안드로이드 5로 올려 본다.
 */
class AppVersionControllerTest {

	private static final String APP_STORE = "https://apps.apple.com/app/id1234567890";

	private static final String GOOGLE_PLAY = "https://play.google.com/store/apps/details?id=site.odostudio.app";

	private final MockMvc mockMvc = MockMvcBuilders
		.standaloneSetup(new AppVersionController(
				new AppVersionProperties(new PlatformVersion(3, APP_STORE), new PlatformVersion(5, GOOGLE_PLAY))))
		.build();

	@ParameterizedTest(name = "{0} 빌드 {1} → {2}")
	@CsvSource({ "IOS, 1, true", "IOS, 2, true", "IOS, 3, false", "IOS, 4, false", "ANDROID, 4, true",
			"ANDROID, 5, false", "ANDROID, 6, false" })
	@DisplayName("플랫폼마다 최소보다 작은 빌드만 업데이트가 필요하고, 그 플랫폼의 스토어 주소를 준다")
	void updateRequired(String platform, int build, boolean required) throws Exception {
		mockMvc.perform(get("/api/app/version-check?platform=" + platform + "&build=" + build))
			.andExpect(status().isOk())
			.andExpect(content().json("""
					{ "updateRequired": %s, "storeUrl": "%s" }
					""".formatted(required, platform.equals("IOS") ? APP_STORE : GOOGLE_PLAY), JsonCompareMode.STRICT));
	}

}
