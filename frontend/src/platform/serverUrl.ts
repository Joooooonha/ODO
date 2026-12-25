/**
 * 서버를 부르거나 가리키는 전체 주소. API 호출, 알림 실시간 연결, 초대 링크가 쓴다.
 * 앱(Capacitor)의 화면 출처는 앱 안의 주소라 서버에 닿지 않으므로 앱 빌드는 운영 서버를, 웹은 지금 출처를 쓴다.
 * 웹 빌드에 운영 주소가 남지 않게 여기서 __NATIVE_APP__을 직접 본다.
 */
export function serverUrl(path: string): string {
  return new URL(path, __NATIVE_APP__ ? 'https://odostudio.site' : window.location.origin).toString();
}
