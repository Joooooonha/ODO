import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { logout, useSession } from '../auth/session';
import { ActionError } from '../ui/ActionError';
import { Button } from '../ui/Button';
import { Form, useOdoForm } from '../ui/form/Form';
import { ListRow } from '../ui/ListRow';
import { LoadFailed } from '../ui/LoadFailed';
import { Section } from '../ui/Section';
import { Sheet } from '../ui/Sheet';
import { Skeleton, SkeletonBlock } from '../ui/Skeleton';
import { showToast } from '../ui/toast';
import { useDelayedVisible } from '../ui/useDelayedVisible';
import styles from './account.module.css';
import { meQuery, type Me } from './me';
import { nameFormSchema } from './name';
import { NameField } from './NameField';
import { useSaveName } from './useSaveName';

/**
 * "내 정보" 묶음: 이름 바꾸기와 로그아웃. 팀 탭과 팀이 없을 때 화면에 둔다.
 * 12_Account_spec.md 화면 섹션의 "내 정보". 로그인한 동안에만 그린다(로그아웃 뒤 서버 데이터가 다시 생기지 않게).
 */
export function MyInfoSection() {
  const signedIn = useSession((state) => state.status === 'authenticated');
  return signedIn ? <MyInfo /> : null;
}

function MyInfo() {
  const me = useQuery(meQuery);
  const showSkeleton = useDelayedVisible(me.isPending);
  const [renaming, setRenaming] = useState(false);

  return (
    <div className={styles.myInfo}>
      <Section title="내 정보">
        {me.data ? (
          <ListRow title="이름" description={me.data.name} onClick={() => setRenaming(true)} chevron />
        ) : me.isError ? (
          <LoadFailed error={me.error} onRetry={() => me.refetch()} />
        ) : (
          showSkeleton && (
            <Skeleton>
              <SkeletonBlock height={56} />
            </Skeleton>
          )
        )}
        {/* 로그아웃은 확인 없이 한다. 다시 로그인하면 되돌릴 수 있다 */}
        <Button variant="text" className={styles.logout} onClick={() => void logout()}>
          로그아웃
        </Button>
      </Section>
      {me.data && (
        <Sheet open={renaming} onOpenChange={setRenaming} title="이름 바꾸기">
          <RenameForm me={me.data} onSaved={() => setRenaming(false)} />
        </Sheet>
      )}
    </div>
  );
}

/** 시트를 열 때마다 새로 만들어져, 지금 이름이 채워진다 */
function RenameForm({ me, onSaved }: { me: Me; onSaved: () => void }) {
  const form = useOdoForm({ schema: nameFormSchema, defaultValues: { name: me.name } });
  const { save, error } = useSaveName(form);

  return (
    <Form
      form={form}
      onSubmit={async (values) => {
        if (!(await save(values.name))) return;
        onSaved();
        showToast('이름을 바꿨어요');
      }}
    >
      <NameField />
      <div className={styles.sheetActions}>
        {error !== null && <ActionError error={error} />}
        <Button variant="primary" type="submit" block pending={form.formState.isSubmitting}>
          저장
        </Button>
      </div>
    </Form>
  );
}
