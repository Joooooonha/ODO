package com.odo.appversion.application;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * odo.app.version.* 설정. 플랫폼마다 쓸 수 있는 최소 빌드 번호와 스토어 주소다.
 * 최소 빌드 번호를 올릴 때 지킬 것은 15_MobileApp_spec.md의 "오래된 앱 버전"에 있다.
 */
@ConfigurationProperties("odo.app.version")
public record AppVersionProperties(PlatformVersion ios, PlatformVersion android) {

	public AppVersionProperties {
		if (ios == null || android == null) {
			throw new IllegalStateException("odo.app.version에는 ios와 android가 모두 있어야 한다");
		}
	}

	public PlatformVersion of(AppPlatform platform) {
		return switch (platform) {
			case IOS -> ios;
			case ANDROID -> android;
		};
	}

	/**
	 * @param minimumBuild 쓸 수 있는 가장 낮은 빌드 번호. 1이면 아무도 막지 않는다
	 * @param storeUrl 업데이트하러 갈 스토어 주소. 스토어에 앱을 등록하기 전이면 null이고, 빈 값도 null로 본다
	 */
	public record PlatformVersion(int minimumBuild, String storeUrl) {

		public PlatformVersion {
			if (storeUrl != null && storeUrl.isBlank()) {
				storeUrl = null;
			}
			if (minimumBuild < 1) {
				throw new IllegalStateException("odo.app.version의 minimum-build는 1 이상이어야 한다");
			}
			if (storeUrl != null && !storeUrl.startsWith("https://")) {
				throw new IllegalStateException("odo.app.version의 store-url은 https 주소여야 한다");
			}
			// 업데이트하러 갈 곳이 없는 안내로 앱을 막지 않는다
			if (storeUrl == null && minimumBuild > 1) {
				throw new IllegalStateException("odo.app.version의 store-url 없이 minimum-build를 올릴 수 없다");
			}
		}

		public boolean requiresUpdate(int build) {
			return build < minimumBuild;
		}

	}

}
