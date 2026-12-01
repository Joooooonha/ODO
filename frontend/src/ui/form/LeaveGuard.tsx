import { useBlocker } from '@tanstack/react-router';
import { ConfirmDialog } from '../ConfirmDialog';

/**
 * 입력한 내용이 있는데 다른 화면으로 가려 하면(뒤로 가기 포함) 버릴지 묻는다. DESIGN.md 9번 "화면을 떠날 때".
 * 새로 고침과 탭 닫기에는 묻지 않는다(브라우저 경고는 업로드에만 쓴다).
 * 저장한 뒤 이동하는 화면은 `when={isDirty && !isSubmitSuccessful}`처럼 저장이 끝나면 꺼야 한다.
 */
export function LeaveGuard({ when }: { when: boolean }) {
  const blocker = useBlocker({
    shouldBlockFn: ({ current, next }) => when && current.pathname !== next.pathname,
    enableBeforeUnload: false,
    withResolver: true,
  });
  const blocked = blocker.status === 'blocked';

  return (
    <ConfirmDialog
      open={blocked}
      onOpenChange={(open) => {
        if (!open) blocker.reset?.();
      }}
      title="쓰던 내용을 버릴까요?"
      confirmLabel="버리기"
      onConfirm={() => blocker.proceed?.()}
    />
  );
}
