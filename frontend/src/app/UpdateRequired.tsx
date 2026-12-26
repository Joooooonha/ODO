import { useEffect, type ReactNode } from 'react';
import { useRequiredUpdate } from '../platform/appVersion';
import { Button } from '../ui/Button';
import stateStyles from '../ui/states.module.css';
import styles from './AppShell.module.css';
import { applyThemeColor } from './screen';

/** 더 쓸 수 없는 버전이면 화면 전체를 업데이트 안내로 바꾼다. 15_MobileApp_spec.md "화면별 구성" */
export function UpdateGate({ children }: { children: ReactNode }) {
  const storeUrl = useRequiredUpdate((state) => state.storeUrl);
  return storeUrl === null ? children : <UpdateRequired storeUrl={storeUrl} />;
}

function UpdateRequired({ storeUrl }: { storeUrl: string }) {
  useEffect(() => {
    applyThemeColor('white');
  }, []);
  return (
    <div className={styles.shell} data-background="white">
      <main className={styles.column}>
        <section className={stateStyles.state}>
          <h1 className={stateStyles.title}>새 버전으로 업데이트해 주세요</h1>
          <p className={stateStyles.description}>지금 버전은 더 이상 쓸 수 없어요. 업데이트한 뒤 다시 열어 주세요.</p>
          <div className={stateStyles.action}>
            {/* 앱 밖에서 스토어를 연다 */}
            <Button variant="primary" onClick={() => window.open(storeUrl, '_blank', 'noopener')}>
              업데이트
            </Button>
          </div>
        </section>
      </main>
    </div>
  );
}
