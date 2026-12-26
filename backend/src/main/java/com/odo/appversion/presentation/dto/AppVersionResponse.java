package com.odo.appversion.presentation.dto;

import com.odo.appversion.application.AppVersionProperties.PlatformVersion;

/** 가장 오래된 앱도 읽는 응답이라, 앱을 출시한 뒤에는 필드의 이름과 뜻을 바꾸지 않는다. */
public record AppVersionResponse(boolean updateRequired, String storeUrl) {

	public static AppVersionResponse of(PlatformVersion version, int build) {
		return new AppVersionResponse(version.requiresUpdate(build), version.storeUrl());
	}

}
