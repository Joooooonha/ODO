import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams, useRouter } from '@tanstack/react-router';
import { useState } from 'react';
import type { z } from 'zod';
import { ApiError } from '../api/http';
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
import { Skeleton, SkeletonBlock } from '../ui/Skeleton';
import { showToast } from '../ui/toast';
import { useDelayedVisible } from '../ui/useDelayedVisible';
import { scheduleKey, scheduleQuery, schedulesKey, updateSchedule, type ScheduleDetail } from './scheduleApi';
import { ScheduleFields, type ScheduleFormValues } from './ScheduleFields';
import { applyScheduleError, type ScheduleFailure } from './scheduleFormErrors';
import { parseCapacity, scheduleFormSchema, seoulIso, toDateTimeValues } from './scheduleInput';
import styles from './scheduleForm.module.css';

/** 일정 수정(팀장). 03_Schedule_spec.md 화면 섹션의 "일정 수정", "상태별 화면" */
export function ScheduleEditScreen() {
  const signedIn = useSession((state) => state.status === 'authenticated');
  const { teamId, scheduleId } = useParams({ strict: false });
  return (
    <section data-testid="screen-schedule-edit">
      <ScreenHeader title="일정 수정" fallback={`/teams/${teamId}/schedules/${scheduleId}`} />
      {signedIn && <EditContent teamId={Number(teamId)} scheduleId={Number(scheduleId)} />}
    </section>
  );
}

function EditContent({ teamId, scheduleId }: { teamId: number; scheduleId: number }) {
  const query = useQuery(scheduleQuery(scheduleId));
  const team = useQuery(teamQuery(teamId));
  const showSkeleton = useDelayedVisible(query.isPending || team.isPending);
  const list = { label: '일정 목록으로', href: `/teams/${teamId}/schedules` };
  const detail = { label: '일정 상세로', href: `/teams/${teamId}/schedules/${scheduleId}` };

  if (query.isError && !query.data) {
    return query.error instanceof ApiError && query.error.status === 404 ? (
      <Missing title="찾을 수 없는 일정이에요" back={list} />
    ) : (
      <LoadFailed error={query.error} onRetry={() => query.refetch()} />
    );
  }
  if (team.isError && !team.data) return <LoadFailed error={team.error} onRetry={() => team.refetch()} />;
  if (!query.data || !team.data) {
    return (
      showSkeleton && (
        <Skeleton>
          <SkeletonBlock height={44} />
          <SkeletonBlock height={44} />
          <SkeletonBlock height={44} />
        </Skeleton>
      )
    );
  }
  if (query.data.teamId !== teamId) return <Missing title="찾을 수 없는 일정이에요" back={list} />;
  if (team.data.myRole !== 'LEADER') return <Missing title="일정은 팀장만 고칠 수 있어요" back={detail} />;
  if (query.data.status === 'DONE') return <Missing title="끝난 일정은 고칠 수 없어요" back={detail} />;
  return <EditForm teamId={teamId} schedule={query.data} />;
}

function valuesOf(schedule: ScheduleDetail): ScheduleFormValues {
  const start = toDateTimeValues(schedule.startAt);
  const deadline = schedule.voteDeadline ? toDateTimeValues(schedule.voteDeadline) : { date: '', time: '' };
  return {
    title: schedule.title,
    date: start.date,
    time: start.time,
    duration: schedule.durationMinutes,
    roomId: schedule.practiceRoom?.id ?? null,
    roomName: schedule.practiceRoom?.name ?? '',
    memo: schedule.memo ?? '',
    votingEnabled: schedule.votingEnabled,
    voteDate: deadline.date,
    voteTime: deadline.time,
    deadlineTouched: true,
    capacity: schedule.capacity === null ? '' : String(schedule.capacity),
    requiredIds: [],
  };
}

function EditForm({ teamId, schedule }: { teamId: number; schedule: ScheduleDetail }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const voting = !schedule.votingEnabled ? 'none' : schedule.votingClosed ? 'closed' : 'editable';
  const schema = scheduleFormSchema({
    create: false,
    original: { startAt: schedule.startAt, voteDeadline: schedule.voteDeadline },
    deadlineEditable: voting === 'editable',
  });
  const form = useOdoForm({ schema, defaultValues: valuesOf(schedule) });
  const [failure, setFailure] = useState<ScheduleFailure | null>(null);

  async function submit(values: z.output<typeof schema>) {
    setFailure(null);
    // 마감이 지났으면 칸이 없으니 저장된 마감과 정원을 그대로 보낸다(같은 값은 서버가 다시 검사하지 않는다)
    const keep = voting === 'closed' && schedule.voteDeadline;
    try {
      await updateSchedule(schedule.id, {
        title: values.title,
        startAt: seoulIso(values.date, values.time),
        durationMinutes: values.duration,
        practiceRoomId: values.roomId,
        memo: values.memo,
        voteDeadline: keep
          ? seoulIso(...(Object.values(toDateTimeValues(schedule.voteDeadline!)) as [string, string]))
          : voting === 'editable'
            ? seoulIso(values.voteDate, values.voteTime)
            : null,
        capacity:
          voting === 'closed'
            ? schedule.capacity
            : voting === 'editable'
              ? (parseCapacity(values.capacity) ?? null)
              : null,
      });
      void queryClient.invalidateQueries({ queryKey: scheduleKey(schedule.id) });
      void queryClient.invalidateQueries({ queryKey: schedulesKey(teamId) });
      void queryClient.invalidateQueries({ queryKey: ['home'] });
      await router.navigate({ href: `/teams/${teamId}/schedules/${schedule.id}`, ignoreBlocker: true });
      showToast('저장했어요');
    } catch (error) {
      const result = applyScheduleError(form.setError as never, error);
      if (result.kind === 'message') {
        if (result.code === 'NOT_TEAM_LEADER')
          void queryClient.invalidateQueries({ queryKey: teamQuery(teamId).queryKey });
        // 마감이 지났거나 끝난 일정이면 화면의 상태가 달라졌으니 다시 읽는다
        else void queryClient.invalidateQueries({ queryKey: scheduleKey(schedule.id) });
      }
      if (result.kind !== 'field') setFailure(result);
    }
  }

  return (
    <div className={styles.form}>
      <Form form={form} onSubmit={submit}>
        <LeaveGuard when={form.formState.isDirty} />
        <ScheduleFields teamId={teamId} mode="edit" voting={voting} />
        <BottomAction screen="white">
          {failure?.kind === 'message' && <ActionError message={failure.message} />}
          {failure?.kind === 'other' && <ActionError error={failure.error} />}
          <Button variant="primary" type="submit" pending={form.formState.isSubmitting}>
            저장
          </Button>
        </BottomAction>
      </Form>
    </div>
  );
}
