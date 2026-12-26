package com.odo.appversion.presentation;

import com.odo.support.IntegrationTest;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.json.JsonCompareMode;
import org.springframework.test.web.servlet.MockMvc;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * 앱 버전 확인(15_MobileApp_spec.md "앱 버전 확인"). 최소 빌드 번호와 스토어 주소는 application-test.yaml의 값이다. 모두 로그인하지 않은 요청이다.
 */
@IntegrationTest
class AppVersionIntegrationTest {

	private static final String PATH = "/api/app/version-check";

	@Autowired
	MockMvc mockMvc;

	@Test
	@DisplayName("안드로이드: 로그인하지 않아도 업데이트가 필요 없다는 답과 스토어 주소를 받는다")
	void android() throws Exception {
		mockMvc.perform(get(PATH + "?platform=ANDROID&build=1"))
			.andExpect(status().isOk())
			.andExpect(content().json("""
					{
					  "updateRequired": false,
					  "storeUrl": "https://play.google.com/store/apps/details?id=site.odostudio.app"
					}
					""", JsonCompareMode.STRICT));
	}

	@Test
	@DisplayName("아이폰: 스토어 주소가 아직 없으면 storeUrl은 null이다")
	void ios() throws Exception {
		mockMvc.perform(get(PATH + "?platform=IOS&build=1"))
			.andExpect(status().isOk())
			.andExpect(content().json("""
					{ "updateRequired": false, "storeUrl": null }
					""", JsonCompareMode.STRICT));
	}

	@ParameterizedTest(name = "{0}")
	@ValueSource(strings = { "capacitor://localhost", "https://localhost" })
	@DisplayName("앱 화면의 출처에서 응답을 읽을 수 있다")
	void readableFromApp(String origin) throws Exception {
		mockMvc.perform(get(PATH + "?platform=ANDROID&build=1").header("Origin", origin))
			.andExpect(status().isOk())
			.andExpect(header().string("Access-Control-Allow-Origin", origin));
	}

	@ParameterizedTest(name = "[{0}]")
	@ValueSource(strings = { "", "?build=1", "?platform=ANDROID", "?platform=&build=1", "?platform=ANDROID&build=",
			"?platform=WINDOWS&build=1", "?platform=ANDROID&build=1.2", "?platform=ANDROID&build=abc",
			"?platform=ANDROID&build=0", "?platform=ANDROID&build=-1", "?platform=ANDROID&build=99999999999" })
	@DisplayName("값이 없거나 잘못되면 400 INVALID_REQUEST다")
	void invalidRequest(String query) throws Exception {
		mockMvc.perform(get(PATH + query))
			.andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
	}

	@ParameterizedTest(name = "{0}")
	@ValueSource(strings = { "/api/app", "/api/app/other", "/api/app/version-check/other" })
	@DisplayName("버전 확인만 열고, /api/app 아래의 다른 주소는 로그인을 요구한다")
	void othersNeedLogin(String path) throws Exception {
		mockMvc.perform(get(path)).andExpect(status().isUnauthorized());
		mockMvc.perform(get(PATH + "?platform=ANDROID&build=1")).andExpect(status().isOk());
	}

}
