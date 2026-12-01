import { Toast } from '@base-ui/react/toast';
import styles from './toast.module.css';

// 토스트: 행동의 결과를 짧게 알린다. DESIGN.md 6번 "토스트"

const DURATION_MS = 3_000;
const DURATION_WITH_ACTION_MS = 5_000;

const toastManager = Toast.createToastManager();

export interface ToastOptions {
  /** 되돌리기 같은 행동 버튼. 있으면 5초 동안 보인다 */
  action?: { label: string; onClick: () => void };
}

/** 어디서든 토스트를 띄운다(예: showToast('영상을 올렸어요')) */
// 토스트를 띄우는 함수와 그리는 부품을 한 곳에 둔다. 개발 중 고쳐 쓰기(fast refresh)가 이 파일만 새로 불러오지 못해도 괜찮다
// eslint-disable-next-line react-refresh/only-export-components
export function showToast(message: string, { action }: ToastOptions = {}): void {
  const id: string = toastManager.add({
    title: message,
    timeout: action ? DURATION_WITH_ACTION_MS : DURATION_MS,
    actionProps: action
      ? {
          children: action.label,
          onClick: () => {
            action.onClick();
            toastManager.close(id);
          },
        }
      : undefined,
  });
}

function ToastList() {
  const { toasts } = Toast.useToastManager();
  return (
    <Toast.Portal>
      <Toast.Viewport className={styles.viewport}>
        {toasts.map((toast) => (
          <Toast.Root key={toast.id} toast={toast} data-testid="toast" className={styles.toast}>
            <Toast.Content className={styles.content}>
              <Toast.Title className={styles.message} />
              <Toast.Action className={styles.action} />
            </Toast.Content>
          </Toast.Root>
        ))}
      </Toast.Viewport>
    </Toast.Portal>
  );
}

/** 토스트를 그리는 곳. 앱에 하나만 둔다(router.tsx) */
export function Toaster() {
  return (
    <Toast.Provider toastManager={toastManager} limit={1}>
      <ToastList />
    </Toast.Provider>
  );
}
