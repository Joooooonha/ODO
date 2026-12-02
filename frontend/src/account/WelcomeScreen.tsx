import { useQuery } from '@tanstack/react-query';
import { useLocation, useRouter } from '@tanstack/react-router';
import { useEffect } from 'react';
import { sanitizeRedirect } from '../auth/redirect';
import { useSession } from '../auth/session';
import { ActionError } from '../ui/ActionError';
import { BottomAction } from '../ui/BottomAction';
import { Button } from '../ui/Button';
import { Form, useOdoForm } from '../ui/form/Form';
import { LeaveGuard } from '../ui/form/LeaveGuard';
import styles from './account.module.css';
import { meQuery } from './me';
import { nameFormSchema } from './name';
import { NameField } from './NameField';
import { useSaveName } from './useSaveName';

/** 이름 확인. 12_Account_spec.md 화면 섹션의 "이름 확인", "상태별 화면" */
export function WelcomeScreen() {
  const router = useRouter();
  const search = useLocation({ select: (location) => location.search as Record<string, unknown> });
  const signedIn = useSession((state) => state.status === 'authenticated');
  const me = useQuery({ ...meQuery, enabled: signedIn });
  const form = useOdoForm({ schema: nameFormSchema, defaultValues: { name: '' } });
  const { isDirty, isSubmitting } = form.formState;
  const { save, error } = useSaveName(form);

  // 정리된 카카오 닉네임을 채운다. 그 사이에 입력한 것은 덮어쓰지 않는다
  const name = me.data?.name;
  const { reset } = form;
  useEffect(() => {
    if (name !== undefined) reset({ name }, { keepDirtyValues: true });
  }, [name, reset]);

  /** 이동하기 직전에 돌아갈 주소를 검사한다(open redirect 방지). 직접 고른 이동이라 버리기 확인을 묻지 않는다 */
  function leave() {
    return router.navigate({ href: sanitizeRedirect(search.next), replace: true, ignoreBlocker: true });
  }

  return (
    <section data-testid="screen-welcome" className={styles.welcome}>
      <h1 className={styles.title}>이름을 확인해 주세요</h1>
      <p className={styles.lead}>팀원들에게 이 이름으로 보여요. 나중에 팀 탭에서 바꿀 수 있어요</p>
      <Form
        form={form}
        onSubmit={async (values) => {
          if (await save(values.name)) await leave();
        }}
      >
        <LeaveGuard when={isDirty} />
        <NameField />
        <BottomAction screen="white">
          {me.isError && (
            <>
              <ActionError error={me.error} />
              <Button variant="secondary" pending={me.isFetching} onClick={() => void me.refetch()}>
                다시 불러오기
              </Button>
            </>
          )}
          {error !== null && <ActionError error={error} />}
          <Button variant="primary" type="submit" pending={isSubmitting}>
            저장
          </Button>
          <Button variant="text" onClick={() => void leave()}>
            건너뛰기
          </Button>
        </BottomAction>
      </Form>
    </section>
  );
}
