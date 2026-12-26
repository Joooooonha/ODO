package com.odo.appversion.presentation;

import com.odo.appversion.application.AppPlatform;
import com.odo.appversion.application.AppVersionProperties;
import com.odo.appversion.presentation.dto.AppVersionResponse;
import com.odo.common.error.InvalidRequestException;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * 앱 버전 확인. 15_MobileApp_spec.md의 API 명세. 로그인 없이 부른다(SecurityConfig).
 * 이미 설치된 앱의 코드는 고칠 수 없으므로, 앱을 출시한 뒤에는 주소와 요청 값, 응답 필드를 바꾸지 않는다.
 * 업데이트가 필요해도 물어본 것에 답한 것이라 200이다.
 */
@RestController
@RequiredArgsConstructor
public class AppVersionController {

	public static final String PATH = "/api/app/version-check";

	private final AppVersionProperties properties;

	@GetMapping(PATH)
	public AppVersionResponse check(@RequestParam AppPlatform platform, @RequestParam int build) {
		if (build < 1) {
			throw new InvalidRequestException();
		}
		return AppVersionResponse.of(properties.of(platform), build);
	}

}
