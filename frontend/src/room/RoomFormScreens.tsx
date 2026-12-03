import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams, useRouter } from '@tanstack/react-router';
import { useState } from 'react';
import type { z } from 'zod';
import { ApiError } from '../api/http';
import { useSession } from '../auth/session';
import { createRoom } from '../schedule/scheduleApi';
import { practiceRoomsQuery, teamQuery } from '../team/teamApi';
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
import { RoomFields } from './RoomFields';
import { applyRoomError, type RoomFailure } from './roomErrors';
import { roomFormSchema } from './roomInput';
import { roomKey, roomQuery, updateRoom, type RoomDetail } from './roomApi';
import styles from './room.module.css';

type RoomFormValues = z.input<typeof roomFormSchema>;

const EMPTY: RoomFormValues = { name: '', address: '', password: '', rentalFee: '', memo: '' };

/** 연습실 등록(팀장). 03_Schedule_spec.md 화면 섹션의 "연습실 등록과 수정" */
export function RoomCreateScreen() {
  const signedIn = useSession((state) => state.status === 'authenticated');
  const teamId = Number(useParams({ strict: false }).teamId);
  return (
    <section data-testid="screen-practice-room-new">
      <ScreenHeader title="연습실 등록" fallback={`/teams/${teamId}/practice-rooms`} />
      {signedIn && <CreateContent teamId={teamId} />}
    </section>
  );
}

function CreateContent({ teamId }: { teamId: number }) {
  const team = useQuery(teamQuery(teamId));
  if (team.isError && !team.data) return <LoadFailed error={team.error} onRetry={() => team.refetch()} />;
  if (!team.data) return null;
  if (team.data.myRole !== 'LEADER') {
    return (
      <Missing
        title="연습실은 팀장만 등록할 수 있어요"
        back={{ label: '연습실 목록으로', href: `/teams/${teamId}/practice-rooms` }}
      />
    );
  }
  return <CreateForm teamId={teamId} />;
}

function CreateForm({ teamId }: { teamId: number }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const form = useOdoForm({ schema: roomFormSchema, defaultValues: EMPTY });
  const [failure, setFailure] = useState<RoomFailure | null>(null);

  async function submit(values: z.output<typeof roomFormSchema>) {
    setFailure(null);
    try {
      const created = await createRoom(teamId, values);
      void queryClient.invalidateQueries({ queryKey: practiceRoomsQuery(teamId).queryKey });
      await router.navigate({ href: `/teams/${teamId}/practice-rooms/${created.id}`, ignoreBlocker: true });
      showToast('연습실을 등록했어요');
    } catch (error) {
      const result = applyRoomError(form.setError as never, error);
      if (result.kind !== 'field') setFailure(result);
    }
  }

  return <FormBody form={form} onSubmit={submit} failure={failure} label="등록" />;
}

/** 연습실 수정(팀장). 03_Schedule_spec.md 화면 섹션의 "연습실 등록과 수정" */
export function RoomEditScreen() {
  const signedIn = useSession((state) => state.status === 'authenticated');
  const { teamId, roomId } = useParams({ strict: false });
  return (
    <section data-testid="screen-practice-room-edit">
      <ScreenHeader title="연습실 수정" fallback={`/teams/${teamId}/practice-rooms/${roomId}`} />
      {signedIn && <EditContent teamId={Number(teamId)} roomId={Number(roomId)} />}
    </section>
  );
}

function EditContent({ teamId, roomId }: { teamId: number; roomId: number }) {
  const query = useQuery(roomQuery(roomId));
  const team = useQuery(teamQuery(teamId));
  const showSkeleton = useDelayedVisible(query.isPending || team.isPending);
  const list = { label: '연습실 목록으로', href: `/teams/${teamId}/practice-rooms` };

  if (query.isError && !query.data) {
    return query.error instanceof ApiError && query.error.status === 404 ? (
      <Missing title="찾을 수 없는 연습실이에요" back={list} />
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
  if (query.data.teamId !== teamId) return <Missing title="찾을 수 없는 연습실이에요" back={list} />;
  if (team.data.myRole !== 'LEADER') {
    return (
      <Missing
        title="연습실은 팀장만 고칠 수 있어요"
        back={{ label: '연습실 상세로', href: `/teams/${teamId}/practice-rooms/${roomId}` }}
      />
    );
  }
  return <EditForm teamId={teamId} room={query.data} />;
}

function valuesOf(room: RoomDetail): RoomFormValues {
  return {
    name: room.name,
    address: room.address ?? '',
    password: room.password ?? '',
    rentalFee: room.rentalFee === null ? '' : String(room.rentalFee),
    memo: room.memo ?? '',
  };
}

function EditForm({ teamId, room }: { teamId: number; room: RoomDetail }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const form = useOdoForm({ schema: roomFormSchema, defaultValues: valuesOf(room) });
  const [failure, setFailure] = useState<RoomFailure | null>(null);

  async function submit(values: z.output<typeof roomFormSchema>) {
    setFailure(null);
    try {
      await updateRoom(room.id, values);
      void queryClient.invalidateQueries({ queryKey: practiceRoomsQuery(teamId).queryKey });
      void queryClient.invalidateQueries({ queryKey: roomKey(room.id) });
      await router.navigate({ href: `/teams/${teamId}/practice-rooms/${room.id}`, ignoreBlocker: true });
      showToast('저장했어요');
    } catch (error) {
      const result = applyRoomError(form.setError as never, error);
      if (result.kind !== 'field') setFailure(result);
    }
  }

  return <FormBody form={form} onSubmit={submit} failure={failure} label="저장" />;
}

function FormBody({
  form,
  onSubmit,
  failure,
  label,
}: {
  form: ReturnType<typeof useOdoForm<typeof roomFormSchema>>;
  onSubmit: (values: z.output<typeof roomFormSchema>) => Promise<void>;
  failure: RoomFailure | null;
  label: '등록' | '저장';
}) {
  return (
    <div className={styles.form}>
      <Form form={form} onSubmit={onSubmit}>
        <LeaveGuard when={form.formState.isDirty} />
        <RoomFields />
        <BottomAction screen="white">
          {failure?.kind === 'message' && <ActionError message={failure.message} />}
          {failure?.kind === 'other' && <ActionError error={failure.error} />}
          <Button variant="primary" type="submit" pending={form.formState.isSubmitting}>
            {label}
          </Button>
        </BottomAction>
      </Form>
    </div>
  );
}
