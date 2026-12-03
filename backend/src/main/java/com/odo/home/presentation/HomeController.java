package com.odo.home.presentation;

import com.odo.auth.presentation.LoginAccountId;
import com.odo.home.application.HomeService;
import com.odo.home.presentation.dto.HomeResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * 첫 화면 조회. 01_Home_spec.md의 API 명세. 첫 화면은 특정 팀이나 자원에 속하지 않아 경로에 ID가 없다.
 * 보여 줄 것이 없거나 속한 팀이 없어도 200에 빈 내용이다.
 */
@RestController
@RequestMapping("/api")
@RequiredArgsConstructor
public class HomeController {

	private final HomeService homeService;

	@GetMapping("/home")
	public HomeResponse findHome(@LoginAccountId long accountId) {
		return HomeResponse.from(homeService.findHome(accountId));
	}

}
