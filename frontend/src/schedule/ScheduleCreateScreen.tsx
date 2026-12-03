import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams, useRouter } from '@tanstack/react-router';
import { useState } from 'react';
import type { z } from 'zod';
import { useSession } from '../auth/session';
import { teamQuery } from '../team/teamApi';
import { ActionError } from '../ui/ActionError';
import { BottomAction } from '../ui/BottomAction';
import { Button } from '../ui/Button';
import { Form, useOdoForm } from '../ui/form/Form';
import { LeaveGuard } from '../ui/form/LeaveGuard';
import { LoadFailed } from '../ui/LoadFailed';
import { Missing } from '../ui/Missing';
import { ScreenHeader } from '../ui/ScreenHeader';
import { showToast } from '../ui/toast';
import { createSchedule, schedulesKey } from './scheduleApi';
import { ScheduleFields, type ScheduleFormValues } from './ScheduleFields';
import { applyScheduleError, type ScheduleFailure } from './scheduleFormErrors';
import { parseCapacity, scheduleFormSchema, seoulIso } from './scheduleInput';
import styles from './scheduleForm.module.css';

const DEFAULTS: ScheduleFormValues = {
  title: '',
  date: '',
  time: '',
  duration: 120,
  roomId: null,
  roomName: '',
  memo: '',
  votingEnabled: false,
  voteDate: '',
  voteTime: '',
  deadlineTouched: false,
  capacity: '',
  requiredIds: [],
};

/** 일정 만들기(팀장). 03_Schedule_spec.md 화면 섹션의 "일정 만들기", "상태별 화면" */
export function ScheduleCreateScreen() {
  const signedIn = useSession((state) => state.status === 'authenticated');
  const teamId = Number(useParams({ strict: false }).teamId);
  return (
    <section data-testid="screen-schedule-new">
      <ScreenHeader title="일정 만들기" fallback={`/teams/${teamId}/schedules`} />
      {signedIn && <CreateContent teamId={teamId} />}
    </section>
  );
}

function CreateContent({ teamId }: { teamId: number }) {
  const team = useQuery(teamQuery(teamId));
  if (team.isError) return <LoadFailed error={team.error} onRetry={() => team.refetch()} />;
  if (!team.data) return null;
  if (team.data.myRole !== 'LEADER') {
    return (
      <Missing
        title="일정은 팀장만 만들 수 있어요"
        back={{ label: '일정 목록으로', href: `/teams/${teamId}/schedules` }}
      />
    );
  }
  return <CreateForm teamId={teamId} />;
}

function CreateForm({ teamId }: { teamId: number }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const schema = scheduleFormSchema({ create: true, deadlineEditable: false });
  const form = useOdoForm({ schema, defaultValues: DEFAULTS });
  const [failure, setFailure] = useState<ScheduleFailure | null>(null);

  async function submit(values: z.output<typeof schema>) {
    setFailure(null);
    try {
      const created = await createSchedule(teamId, {
        title: values.title,
        startAt: seoulIso(values.date, values.time),
        durationMinutes: values.duration,
        practiceRoomId: values.roomId,
        memo: values.memo,
        votingEnabled: values.votingEnabled,
        // 마감을 고르지 않았으면 보내지 않아 서버가 기본값을 정한다(화면의 값은 미리보기다)
        voteDeadline:
          values.votingEnabled && values.deadlineTouched ? seoulIso(values.voteDate, values.voteTime) : null,
        capacity: values.votingEnabled ? (parseCapacity(values.capacity) ?? null) : null,
        requiredAccountIds: values.requiredIds,
      });
      void queryClient.invalidateQueries({ queryKey: schedulesKey(teamId) });
      void queryClient.invalidateQueries({ queryKey: ['home'] });
      await router.navigate({ href: `/teams/${teamId}/schedules/${created.id}`, ignoreBlocker: true });
      showToast('일정을 만들었어요');
    } catch (error) {
      const result = applyScheduleError(form.setError as never, error);
      if (result.kind === 'message' && result.code === 'NOT_TEAM_LEADER') {
        void queryClient.invalidateQueries({ queryKey: teamQuery(teamId).queryKey });
      }
      if (result.kind !== 'field') setFailure(result);
    }
  }

  return (
    <div className={styles.form}>
      <Form form={form} onSubmit={submit}>
        <LeaveGuard when={form.formState.isDirty} />
        <ScheduleFields teamId={teamId} mode="create" />
        <BottomAction screen="white">
          {failure?.kind === 'message' && <ActionError message={failure.message} />}
          {failure?.kind === 'other' && <ActionError error={failure.error} />}
          <Button variant="primary" type="submit" pending={form.formState.isSubmitting}>
            일정 만들기
          </Button>
        </BottomAction>
      </Form>
    </div>
  );
}
