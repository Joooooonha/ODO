import { useLocation } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { LOGIN_FAILED_MESSAGE, startAppLogin, useAppLogin } from '../auth/appLogin';
import { sanitizeRedirect } from '../auth/redirect';
import { ActionError } from '../ui/ActionError';
import { BottomAction } from '../ui/BottomAction';
import { Spinner } from '../ui/Spinner';
import { KakaoSymbol } from './KakaoSymbol';
import styles from './account.module.css';

const KAKAO_LOGIN = '/oauth2/authorization/kakao';

/** 로그인. 12_Account_spec.md 화면 섹션의 "로그인", "로그인 화면의 주소 값" */
export function LoginScreen() {
  const search = useLocation({ select: (location) => location.search as Record<string, unknown> });
  // 주소의 next는 누구나 만들 수 있으므로, 서버에 넘기기 직전에 화면에서도 검사한다(open redirect 방지)
  const next = sanitizeRedirect(search.next);
  const href = next === '/' ? KAKAO_LOGIN : `${KAKAO_LOGIN}?redirect=${encodeURIComponent(next)}`;
  const failed = search.error === 'login_failed';
  const expired = search.reason === 'expired';

  const notice = (
    <>
      {failed && <ActionError message={LOGIN_FAILED_MESSAGE} />}
      {!failed && expired && (
        <p role="status" className={styles.notice}>
          다시 로그인해 주세요
        </p>
      )}
    </>
  );

  return (
    <section data-testid="screen-login" className={styles.login}>
      <h1 className={styles.logo}>ODO</h1>
      <p className={styles.intro}>공지, 연습 영상, 일정을 팀 하나에 모아요</p>
      <p className={styles.secondary}>카카오 계정으로 바로 시작해요</p>
      <BottomAction screen="white">
        {__NATIVE_APP__ ? (
          <AppKakaoLogin next={next} notice={notice} />
        ) : (
          <>
            {notice}
            {/* 서버가 처리하는 페이지 이동이라 라우터를 거치지 않는 링크다 */}
            <a href={href} className={styles.kakao}>
              <KakaoSymbol />
              <span className={styles.kakaoLabel}>카카오 로그인</span>
            </a>
          </>
        )}
      </BottomAction>
    </section>
  );
}

/** 앱은 페이지를 이동하지 않고 로그인 창을 띄운다(15_MobileApp_spec.md "화면별 구성") */
function AppKakaoLogin({ next, notice }: { next: string; notice: ReactNode }) {
  const { exchanging, failure } = useAppLogin();

  return (
    <>
      {/* 방금의 실패가 있으면 주소의 안내는 숨긴다 */}
      {failure ? <ActionError {...failure} /> : notice}
      <button
        type="button"
        className={styles.kakao}
        aria-busy={exchanging || undefined}
        onClick={() => {
          if (!exchanging) void startAppLogin(next);
        }}
      >
        <KakaoSymbol />
        <span className={styles.kakaoLabel}>카카오 로그인</span>
        {exchanging && <Spinner />}
      </button>
    </>
  );
}
