import { useRouter } from '@tanstack/react-router';
import { useState } from 'react';
import { errorMessage } from '../api/errorMessage';
import { retryStartSession, useSession } from '../auth/session';
import styles from './SessionUnavailable.module.css';

/**
 * 앱을 열 때 갱신을 확인하지 못했을 때(5xx, 연결 실패). 갱신 토큰은 그대로 유효하므로 로그인 화면으로 보내지 않는다.
 * 12_Account_spec.md "로그인 상태 (화면 쪽 규칙)", DESIGN.md 9번 "화면을 불러오지 못함"
 */
export function SessionUnavailable() {
  const router = useRouter();
  const startError = useSession((state) => state.startError);
  const [retrying, setRetrying] = useState(false);

  async function retry() {
    setRetrying(true);
    try {
      await retryStartSession();
      // 로그인 확인 결과로 화면 주소의 확인(로그인 화면으로 보내기 등)을 다시 한다
      await router.invalidate();
    } finally {
      setRetrying(false);
    }
  }

  return (
    <section className={styles.screen}>
      <h1 className={styles.title}>불러오지 못했어요</h1>
      <p className={styles.cause}>{errorMessage(startError)}</p>
      <button type="button" className={styles.retry} onClick={() => void retry()} disabled={retrying}>
        다시 불러오기
      </button>
    </section>
  );
}
