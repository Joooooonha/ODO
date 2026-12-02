import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams, useRouter } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { z } from 'zod';
import { ApiError } from '../api/http';
import { useSession } from '../auth/session';
import { membersQuery, teamQuery, type TeamMember } from '../team/teamApi';
import { ActionError } from '../ui/ActionError';
import { BottomAction } from '../ui/BottomAction';
import { Button } from '../ui/Button';
import { Form, useOdoForm } from '../ui/form/Form';
import { LeaveGuard } from '../ui/form/LeaveGuard';
import { TextArea } from '../ui/form/TextArea';
import { TextField } from '../ui/form/TextField';
import { LoadFailed } from '../ui/LoadFailed';
import { Missing } from '../ui/Missing';
import { ScreenHeader } from '../ui/ScreenHeader';
import { showToast } from '../ui/toast';
import { MemberPicker } from './MemberPicker';
import { createPerformance, performancesQuery, type PerformanceRole } from './performanceApi';
import {
  PERFORMANCE_DESCRIPTION_ERROR,
  PERFORMANCE_NAME_ERROR,
  performanceDescriptionSchema,
  performanceNameSchema,
} from './performanceInput';
import styles from './performance.module.css';
import { initialPickerRows, type PickerRow } from './pickerRows';

const schema = z.object({
  name: performanceNameSchema,
  description: performanceDescriptionSchema,
  members: z.array(
    z.object({
      accountId: z.number(),
      name: z.string(),
      generation: z.number().nullable(),
      isLeader: z.boolean(),
      listed: z.boolean(),
      director: z.boolean(),
    }),
  ),
});

const MEMBERS_CHANGED = '팀원 목록이 바뀌었어요. 다시 골라 주세요';

/** 공연 만들기(팀장). 06_Performance_spec.md 화면 섹션의 "공연 만들기", "상태별 화면" */
export function PerformanceCreateScreen() {
  const signedIn = useSession((state) => state.status === 'authenticated');
  const teamId = Number(useParams({ strict: false }).teamId);
  return (
    <section data-testid="screen-performance-new">
      <ScreenHeader title="공연 만들기" fallback={`/teams/${teamId}/performances`} />
      {signedIn && <CreateContent teamId={teamId} />}
    </section>
  );
}

function CreateContent({ teamId }: { teamId: number }) {
  const team = useQuery(teamQuery(teamId));
  const members = useQuery(membersQuery(teamId));

  if (team.isError) return <LoadFailed error={team.error} onRetry={() => team.refetch()} />;
  if (members.isError) return <LoadFailed error={members.error} onRetry={() => members.refetch()} />;
  if (!team.data || !members.data) return null;
  if (team.data.myRole !== 'LEADER') {
    return (
      <Missing
        title="공연은 팀장만 만들 수 있어요"
        back={{ label: '공연 목록으로', href: `/teams/${teamId}/performances` }}
      />
    );
  }
  return <CreateForm teamId={teamId} members={members.data} />;
}

function CreateForm({ teamId, members }: { teamId: number; members: TeamMember[] }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const form = useOdoForm({
    schema,
    defaultValues: { name: '', description: '', members: initialPickerRows(members) },
  });
  const [error, setError] = useState<unknown>(null);
  const [membersError, setMembersError] = useState(false);

  // 팀원 목록이 바뀌어 다시 불러오면 고른 것은 지키고 목록만 맞춘다
  const { getValues, setValue } = form;
  useEffect(() => {
    const current = getValues('members') as PickerRow[];
    const next = initialPickerRows(members).map((row) => current.find((c) => c.accountId === row.accountId) ?? row);
    if (JSON.stringify(next.map((r) => r.accountId)) !== JSON.stringify(current.map((r) => r.accountId))) {
      setValue('members', next);
    }
  }, [members, getValues, setValue]);

  async function submit(values: z.output<typeof schema>) {
    setError(null);
    setMembersError(false);
    try {
      const created = await createPerformance(teamId, {
        name: values.name,
        description: values.description,
        members: values.members
          .filter((row) => row.listed)
          .map((row) => ({
            accountId: row.accountId,
            role: (row.director ? 'DIRECTOR' : 'MEMBER') satisfies PerformanceRole,
          })),
      });
      await queryClient.invalidateQueries({ queryKey: performancesQuery(teamId).queryKey });
      await router.navigate({ href: `/teams/${teamId}/performances/${created.id}/videos`, ignoreBlocker: true });
      showToast('공연을 만들었어요');
    } catch (failure) {
      const code = failure instanceof ApiError ? failure.code : null;
      if (code === 'INVALID_PERFORMANCE_NAME') {
        form.setError('name', { message: PERFORMANCE_NAME_ERROR }, { shouldFocus: true });
      } else if (code === 'INVALID_PERFORMANCE_DESCRIPTION') {
        form.setError('description', { message: PERFORMANCE_DESCRIPTION_ERROR }, { shouldFocus: true });
      } else if (code === 'NOT_TEAM_MEMBER' || code === 'DUPLICATE_MEMBER' || code === 'LEADER_NOT_IN_MEMBERS') {
        setMembersError(true);
        await queryClient.invalidateQueries({ queryKey: membersQuery(teamId).queryKey });
      } else if (code === 'NOT_TEAM_LEADER') {
        showToast('이 일을 할 권한이 없어요');
        await queryClient.invalidateQueries({ queryKey: teamQuery(teamId).queryKey });
      } else {
        setError(failure);
      }
    }
  }

  return (
    <div className={styles.form}>
      <Form form={form} onSubmit={submit}>
        <LeaveGuard when={form.formState.isDirty} />
        <TextField name="name" label="공연 이름" maxLength={100} description="한글, 영문, 숫자, 띄어쓰기" />
        <TextArea name="description" label="공연 설명 (선택)" maxLength={100} softLimit />
        <MemberPicker name="members" label="명단" description="디렉터는 곡을 만들고 연습 영상을 올려요" />
        <BottomAction screen="white">
          {membersError && <ActionError message={MEMBERS_CHANGED} />}
          {error !== null && <ActionError error={error} />}
          <Button variant="primary" type="submit" pending={form.formState.isSubmitting}>
            공연 만들기
          </Button>
        </BottomAction>
      </Form>
    </div>
  );
}
