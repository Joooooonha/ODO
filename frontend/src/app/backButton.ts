import type { AnyRouter } from '@tanstack/react-router';
import { updateRequired } from '../platform/appVersion';
import { leaveApp, listenBackButton } from '../platform/device';

// 안드로이드 뒤로 가기의 규칙. 15_MobileApp_spec.md "화면별 구성"

// 열린 창(시트, 확인 창, 메뉴, 팀 목록 카드). 닫히는 중인 창은 뺀다. 토스트도 role이 dialog라 뺀다
const OPEN_LAYER = ['dialog', 'alertdialog', 'menu']
  .map((role) => `[role=${role}]:not([data-ending-style], [data-testid=toast])`)
  .join();

/** 업데이트 안내가 떠 있으면 앱을 나가고, 영상이 전체 화면이면 전체 화면만 끝내고, 시트의 다음 단계면 앞 단계로 가고, 열린 창이 있으면 그 창만 닫고, 로그인 화면이거나 앞 화면이 없으면 앱을 나가고, 아니면 앞 화면으로 간다 */
export function connectBackButton(router: AnyRouter): void {
  void listenBackButton(() => {
    // 안내 뒤에 가려진 화면을 움직이지 않는다
    if (updateRequired()) {
      void leaveApp();
      return;
    }
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
      return;
    }
    const layer = document.querySelector(OPEN_LAYER);
    // 시트의 다음 단계에만 있는 뒤로 버튼(Sheet의 onBack)
    const stepBack = layer?.querySelector<HTMLElement>('[data-sheet-back]');
    if (stepBack) {
      stepBack.click();
    } else if (layer) {
      // 창마다 닫는 함수를 모으지 않고, 모든 창이 받는 Esc를 보낸다
      (document.activeElement ?? document.body).dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }),
      );
    } else if (router.state.location.pathname !== '/login' && router.history.canGoBack()) {
      router.history.back();
    } else {
      void leaveApp();
    }
  });
}
