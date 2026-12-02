import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams, useRouter } from '@tanstack/react-router';
import { useEffect, useMemo, useState } from 'react';
import { z } from 'zod';
import { ApiError } from '../api/http';
import { useSession } from '../auth/session';
import { membersQuery, teamQuery, type TeamMember } from '../team/teamApi';
import { ActionError } from '../ui/ActionError';
import { BottomAction } from '../ui/BottomAction';
import { Button } from '../ui/Button';
import { EmptyState } from '../ui/EmptyState';
import { Form, useOdoForm } from '../ui/form/Form';
import { LeaveGuard } from '../ui/form/LeaveGuard';
import { LoadFailed } from '../ui/LoadFailed';
import { Missing } from '../ui/Missing';
import { ScreenHeader } from '../ui/ScreenHeader';
import { showToast } from '../ui/toast';
import { MemberPicker } from './MemberPicker';
import { addRosterMembers, rosterQuery, type PerformanceRole } from './performanceApi';
import { initialPickerRows, syncPickerRows, type PickerRow } from './pickerRows';
import styles from './performance.module.css';

const schema = z.object({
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

/** 명단에 추가(팀장). 06_Performance_spec.md 화면 섹션의 "명단에 추가", "상태별 화면" */
export function MembersAddScreen() {
  const signedIn = useSession((state) => state.status === 'authenticated');
  const { teamId, performanceId } = useParams({ strict: false });
  const membersHref = `/teams/${teamId}/performances/${performanceId}/members`;
  return (
    <section data-testid="screen-performance-members-add">
      <ScreenHeader title="명단에 추가" fallback={membersHref} />
      {signedIn && (
        <AddContent teamId={Number(teamId)} performanceId={Number(performanceId)} membersHref={membersHref} />
      )}
    </section>
  );
}

function AddContent({
  teamId,
  performanceId,
  membersHref,
}: {
  teamId: number;
  performanceId: number;
  membersHref: string;
}) {
  const team = useQuery(teamQuery(teamId));
  const teamMembers = useQuery(membersQuery(teamId));
  const roster = useQuery(rosterQuery(performanceId));

  if (team.isError) return <LoadFailed error={team.error} onRetry={() => team.refetch()} />;
  if (teamMembers.isError) return <LoadFailed error={teamMembers.error} onRetry={() => teamMembers.refetch()} />;
  if (roster.isError) return <LoadFailed error={roster.error} onRetry={() => roster.refetch()} />;
  if (!team.data || !teamMembers.data || !roster.data) return null;
  if (team.data.myRole !== 'LEADER') {
    return <Missing title="명단은 팀장만 추가할 수 있어요" back={{ label: '명단으로', href: membersHref }} />;
  }
  const inRoster = new Set(roster.data.map((member) => member.accountId));
  const candidates = teamMembers.data.filter((member) => !inRoster.has(member.accountId));
  if (candidates.length === 0) return <EmptyState title="팀원이 모두 명단에 있어요" />;
  return <AddForm teamId={teamId} performanceId={performanceId} membersHref={membersHref} candidates={candidates} />;
}

interface AddFormProps {
  teamId: number;
  performanceId: number;
  membersHref: string;
  candidates: TeamMember[];
}

function AddForm({ teamId, performanceId, membersHref, candidates }: AddFormProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  // 추가할 사람은 처음에 아무도 고르지 않는다(팀장은 이미 명단에 있다)
  const initial = useMemo(
    () => initialPickerRows(candidates).map((row) => ({ ...row, listed: false, director: false })),
    [candidates],
  );
  const form = useOdoForm({ schema, defaultValues: { members: initial } });
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);

  // 목록이 바뀌어 다시 불러오면 고른 것은 지키고 목록만 맞춘다
  const { getValues, setValue, watch } = form;
  useEffect(() => {
    const current = getValues('members') as PickerRow[];
    if (JSON.stringify(initial.map((r) => r.accountId)) !== JSON.stringify(current.map((r) => r.accountId))) {
      setValue('members', syncPickerRows(current, initial));
    }
  }, [initial, getValues, setValue]);

  const rows = (watch('members') ?? []) as PickerRow[];
  const count = rows.filter((row) => row.listed).length;

  async function submit(values: z.output<typeof schema>) {
    setMessage(null);
    setError(null);
    const chosen = values.members.filter((row) => row.listed);
    if (chosen.length === 0) {
      setMessage('추가할 사람을 골라 주세요');
      return;
    }
    try {
      await addRosterMembers(
        performanceId,
        chosen.map((row) => ({
          accountId: row.accountId,
          role: (row.director ? 'DIRECTOR' : 'MEMBER') satisfies PerformanceRole,
        })),
      );
      await queryClient.invalidateQueries({ queryKey: rosterQuery(performanceId).queryKey });
      await router.navigate({ href: membersHref, ignoreBlocker: true });
      showToast(`${chosen.length}명을 추가했어요`);
    } catch (failure) {
      const code = failure instanceof ApiError ? failure.code : null;
      if (code === 'ALREADY_IN_PERFORMANCE') {
        setMessage('그사이 명단이 바뀌었어요. 다시 골라 주세요');
        await queryClient.invalidateQueries({ queryKey: rosterQuery(performanceId).queryKey });
      } else if (code === 'NOT_TEAM_MEMBER' || code === 'DUPLICATE_MEMBER') {
        setMessage('팀원 목록이 바뀌었어요. 다시 골라 주세요');
        await queryClient.invalidateQueries({ queryKey: membersQuery(teamId).queryKey });
      } else if (code === 'EMPTY_MEMBERS') {
        setMessage('추가할 사람을 골라 주세요');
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
        <MemberPicker name="members" label="명단에 추가할 팀원" description="디렉터는 곡을 만들고 연습 영상을 올려요" />
        <BottomAction screen="white">
          {message !== null && <ActionError message={message} />}
          {error !== null && <ActionError error={error} />}
          <Button variant="primary" type="submit" pending={form.formState.isSubmitting}>
            {count}명 추가
          </Button>
        </BottomAction>
      </Form>
    </div>
  );
}
