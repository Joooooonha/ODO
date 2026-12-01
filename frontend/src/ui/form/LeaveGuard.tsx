import { useBlocker } from '@tanstack/react-router';
import { ConfirmDialog } from '../ConfirmDialog';

/**
 * 입력한 내용이 있는데 다른 화면으로 가려 하면(뒤로 가기 포함) 버릴지 묻는다. DESIGN.md 9번 "화면을 떠날 때".
 * 새로 고침과 탭 닫기에는 묻지 않는다(브라우저 경고는 업로드에만 쓴다).
 * 저장하는 화면은 `when={isDirty}`만 두고, 저장에 성공해 보내는 이동에 `ignoreBlocker: true`를 준다.
 * `isSubmitSuccessful`로 끄지 않는다. onSubmit이 끝난 뒤에야 켜지고, 저장을 기다리지 않으면 실패해도 켜진다.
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
