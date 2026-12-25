// 안드로이드 뒤로 가기와 상태 표시줄. 15_MobileApp_spec.md "화면별 구성"
// 앱에서만 동작하고, 웹 빌드에서는 내용이 빠진다.

/** Android의 뒤로 가기를 받게 등록한다. iOS에서는 오지 않는다 */
export async function listenBackButton(listener: () => void): Promise<void> {
  if (__NATIVE_APP__) {
    const { App } = await import('@capacitor/app');
    // 등록하지 못해도 앱은 그대로 쓴다
    await App.addListener('backButton', () => listener()).catch(() => {});
  }
}

/** 앱을 휴대폰의 홈 화면으로 내보낸다. 끝내면(exitApp) 올리던 영상이 끊겨 minimizeApp을 쓴다 */
export async function leaveApp(): Promise<void> {
  if (__NATIVE_APP__) {
    const { App } = await import('@capacitor/app');
    await App.minimizeApp().catch(() => {});
  }
}

/** 상태 표시줄의 글자색을 정한다. 휴대폰의 다크 모드를 따르지 않는다 */
export async function setStatusBarText(text: 'dark' | 'light'): Promise<void> {
  if (__NATIVE_APP__) {
    const { SystemBars, SystemBarsStyle, SystemBarType } = await import('@capacitor/core');
    // 오래된 WebView(--safe-area-inset-top이 0)는 상태 표시줄 자리가 흰 띠라 늘 어두운 글자다
    const oldWebView = document.documentElement.style.getPropertyValue('--safe-area-inset-top') === '0px';
    // style의 이름은 바탕 기준이다. Dark가 밝은 글자다
    const style = text === 'light' && !oldWebView ? SystemBarsStyle.Dark : SystemBarsStyle.Light;
    // 내비게이션 막대는 아래 메뉴 영역이 늘 흰색이라 늘 어두운 글자다
    await SystemBars.setStyle({ style: SystemBarsStyle.Light, bar: SystemBarType.NavigationBar }).catch(() => {});
    // iOS는 bar를 구분하지 않고 마지막 값을 상태 표시줄에 쓰므로, 상태 표시줄을 나중에 정한다
    await SystemBars.setStyle({ style, bar: SystemBarType.StatusBar }).catch(() => {});
  }
}
