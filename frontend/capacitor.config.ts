import type { CapacitorConfig } from '@capacitor/cli';

// 같은 화면을 iOS·Android 앱에 담는 설정(15_MobileApp_spec.md "앱 방식").
// 운영 웹 주소를 띄우지 않고 앱 빌드 결과를 앱 안에 넣는다. 화면의 출처도 Capacitor 기본값을 그대로 쓴다.
const config: CapacitorConfig = {
  // 스토어에 올린 뒤에는 바꿀 수 없다
  appId: 'site.odostudio.app',
  appName: 'ODO',
  webDir: 'dist-app',
  // 정하지 않으면 다크 모드에서 화면 밖이 검게 보인다
  backgroundColor: '#FFFFFF',
  plugins: {
    Keyboard: {
      // iPhone 키보드의 둥근 귀퉁이 뒤를 위의 배경색으로 칠한다. 정하지 않으면 검게 보인다
      autoBackdropColor: 'auto',
    },
  },
};

export default config;
