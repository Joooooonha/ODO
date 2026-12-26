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
  server: {
    // 첫 화면을 열지 못하거나 WebView가 아래 최소 버전보다 낮을 때 여는 페이지. 앱 빌드에만 있다(vite.config.ts)
    errorPath: 'open-failed.html',
  },
  android: {
    // 화면 빌드의 목표(Chrome 111)와 같다. 바꾸면 open-failed.html의 기준도 바꾼다
    minWebViewVersion: 111,
  },
  plugins: {
    SystemBars: {
      // 이름은 바탕 기준이라 LIGHT가 어두운 글자다. 정하지 않으면 다크 모드에서 흰 글자가 되어 open-failed.html의 흰 바탕에 묻힌다.
      // 앱 화면의 글자색은 화면 코드가 다시 정한다(device.ts)
      style: 'LIGHT',
    },
    Keyboard: {
      // iPhone 키보드의 둥근 귀퉁이 뒤를 위의 배경색으로 칠한다. 정하지 않으면 검게 보인다
      autoBackdropColor: 'auto',
    },
  },
};

export default config;
