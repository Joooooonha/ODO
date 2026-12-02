import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { z } from 'zod';
import { ApiError } from '../api/http';
import { logout, useSession } from '../auth/session';
import { membersQuery, updateMyGeneration, type TeamMember } from '../team/teamApi';
import { GENERATION_ERROR, generationSchema } from '../team/teamInput';
import { TextField } from '../ui/form/TextField';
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
export function MyInfoSection({ team }: { team?: TeamMemberInfo }) {
  const signedIn = useSession((state) => state.status === 'authenticated');
  return signedIn ? <MyInfo team={team} /> : null;
}

/** 팀 탭에서는 "이 팀에서 내 기수" 행도 둔다 */
interface TeamMemberInfo {
  teamId: number;
  /** 내 기수. 없으면 null */
  generation: number | null;
}

function MyInfo({ team }: { team?: TeamMemberInfo }) {
  const me = useQuery(meQuery);
  const showSkeleton = useDelayedVisible(me.isPending);
  const [renaming, setRenaming] = useState(false);
  const [editingGeneration, setEditingGeneration] = useState(false);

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
        {team && (
          <ListRow
            title="이 팀에서 내 기수"
            description={team.generation === null ? '없음' : `${team.generation}기`}
            onClick={() => setEditingGeneration(true)}
            chevron
          />
        )}
        {/* 로그아웃은 확인 없이 한다. 다시 로그인하면 되돌릴 수 있다 */}
        <Button variant="text" className={styles.logout} onClick={() => void logout()}>
          로그아웃
        </Button>
      </Section>
      {team && (
        <Sheet open={editingGeneration} onOpenChange={setEditingGeneration} title="이 팀에서 내 기수">
          <GenerationForm team={team} onSaved={() => setEditingGeneration(false)} />
        </Sheet>
      )}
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

const generationFormSchema = z.object({ generation: generationSchema });

/** 이 팀에서 내 기수 시트. 시트를 열 때마다 새로 만들어져 지금 기수가 채워진다 */
function GenerationForm({ team, onSaved }: { team: TeamMemberInfo; onSaved: () => void }) {
  const queryClient = useQueryClient();
  const form = useOdoForm({
    schema: generationFormSchema,
    defaultValues: { generation: team.generation === null ? '' : String(team.generation) },
  });
  const [error, setError] = useState<unknown>(null);

  async function submit(values: z.output<typeof generationFormSchema>) {
    setError(null);
    try {
      const me = await updateMyGeneration(team.teamId, values.generation);
      // 팀원 목록에 있는 내 항목을 바꾼다(팀 탭의 행과 팀원 묶음이 함께 바뀐다)
      queryClient.setQueryData<TeamMember[]>(membersQuery(team.teamId).queryKey, (list) =>
        list?.map((member) => (member.accountId === me.accountId ? me : member)),
      );
      onSaved();
      showToast('기수를 바꿨어요');
    } catch (failure) {
      if (failure instanceof ApiError && failure.code === 'INVALID_GENERATION') {
        form.setError('generation', { message: GENERATION_ERROR }, { shouldFocus: true });
      } else {
        setError(failure);
      }
    }
  }

  return (
    <Form form={form} onSubmit={submit}>
      <TextField name="generation" label="이 팀에서 내 기수" inputMode="numeric" unit="기" />
      <div className={styles.sheetActions}>
        {error !== null && <ActionError error={error} />}
        <Button variant="primary" type="submit" block pending={form.formState.isSubmitting}>
          저장
        </Button>
      </div>
    </Form>
  );
}
