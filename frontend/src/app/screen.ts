import { setStatusBarText } from '../platform/device';

// 화면마다의 바탕과 배치. DESIGN.md 6번 "화면 바탕과 묶음 영역", 7번 "휴대폰과 PC 대응"

/** gray: 회색 바탕 화면(목록과 허브), white: 흰 바탕 화면(로그인, 입력), video: 영상 상세 */
export type ScreenBackground = 'gray' | 'white' | 'video';

declare module '@tanstack/react-router' {
  interface StaticDataRouteOption {
    background?: ScreenBackground;
  }
}

/** 홈 화면에서 앱처럼 열 때 위쪽 상태 표시줄 색(theme-color). DESIGN.md 7번 */
export const THEME_COLORS: Record<ScreenBackground, string> = {
  gray: '#F5F5F5',
  white: '#FFFFFF',
  video: '#000000',
};

export function applyThemeColor(background: ScreenBackground): void {
  let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'theme-color';
    document.head.appendChild(meta);
  }
  meta.content = THEME_COLORS[background];
  // 앱에는 theme-color가 적용되지 않아 상태 표시줄의 글자색을 따로 정한다
  if (__NATIVE_APP__) void setStatusBarText(background === 'video' ? 'light' : 'dark');
}
