import { useSyncExternalStore } from 'react';
import styles from './OfflineBanner.module.css';

function subscribe(callback: () => void) {
  window.addEventListener('online', callback);
  window.addEventListener('offline', callback);
  return () => {
    window.removeEventListener('online', callback);
    window.removeEventListener('offline', callback);
  };
}

/** 인터넷 연결이 끊기면 위에 띠로 알린다(DESIGN.md 9번 "오류") */
export function OfflineBanner() {
  const online = useSyncExternalStore(subscribe, () => navigator.onLine);
  // 알림 영역은 늘 두고 글만 바꿔야 화면 읽기 프로그램이 바뀐 내용을 읽는다
  return (
    <div role="status" className={styles.region}>
      {!online && <p className={styles.banner}>인터넷 연결이 끊겼어요</p>}
    </div>
  );
}
