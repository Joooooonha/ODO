import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { useState } from 'react';
import type { z } from 'zod';
import { practiceRoomsQuery } from '../team/teamApi';
import { ActionError } from '../ui/ActionError';
import { Button } from '../ui/Button';
import { Form, useOdoForm } from '../ui/form/Form';
import { ListRow } from '../ui/ListRow';
import { LoadFailed } from '../ui/LoadFailed';
import { Sheet } from '../ui/Sheet';
import { Skeleton, SkeletonBlock } from '../ui/Skeleton';
import { useDelayedVisible } from '../ui/useDelayedVisible';
import { createRoom } from './scheduleApi';
import { RoomFields } from '../room/RoomFields';
import { applyRoomError, type RoomFailure } from '../room/roomErrors';
import { roomFormSchema } from '../room/roomInput';
import styles from './scheduleForm.module.css';

export interface PickedRoom {
  id: number;
  name: string;
}

interface RoomSheetProps {
  teamId: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 지금 고른 연습실. 없으면 null */
  selectedId: number | null;
  onPick: (room: PickedRoom | null) => void;
}

/** 연습실 고르기 시트와 그 안의 새 연습실 등록. 03_Schedule_spec.md "연습실 고르기 시트" */
export function RoomSheet({ teamId, open, onOpenChange, selectedId, onPick }: RoomSheetProps) {
  const [registering, setRegistering] = useState(false);
  // 목록에 다녀와도 쓰던 내용이 남도록 등록 단계가 아니라 시트가 들고 있는다
  const form = useRoomForm();

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={registering ? '새 연습실 등록' : '장소 고르기'}
      onBack={registering ? () => setRegistering(false) : undefined}
      // 닫힌 뒤에 목록으로 되돌리고 쓰던 내용을 지운다(닫히는 동안 제목이 바뀌지 않게)
      onOpenChangeComplete={(isOpen) => {
        if (isOpen) return;
        setRegistering(false);
        form.reset();
      }}
    >
      {/* 시트는 일정 입력 폼의 React 트리 안에 있어, 안쪽 폼의 제출이 바깥 폼으로 올라가지 않게 막는다 */}
      <div onSubmit={(event) => event.stopPropagation()}>
        {registering ? (
          <RoomForm
            teamId={teamId}
            form={form}
            onRegistered={(room) => {
              onPick(room);
              onOpenChange(false);
            }}
          />
        ) : (
          <RoomList
            teamId={teamId}
            selectedId={selectedId}
            onPick={(room) => {
              onPick(room);
              onOpenChange(false);
            }}
            onRegister={() => setRegistering(true)}
          />
        )}
      </div>
    </Sheet>
  );
}

function RoomList({
  teamId,
  selectedId,
  onPick,
  onRegister,
}: {
  teamId: number;
  selectedId: number | null;
  onPick: (room: PickedRoom | null) => void;
  onRegister: () => void;
}) {
  const rooms = useQuery(practiceRoomsQuery(teamId));
  const showSkeleton = useDelayedVisible(rooms.isPending);
  return (
    <div>
      <ListRow
        current={selectedId === null}
        mainData={{ 'data-testid': 'room-option' }}
        title="장소 없이 두기"
        trailing={selectedId === null ? <Check size={20} aria-hidden="true" /> : undefined}
        noChevron
        onClick={() => onPick(null)}
      />
      {rooms.isError && !rooms.data ? (
        <LoadFailed error={rooms.error} onRetry={() => rooms.refetch()} level={3} compact />
      ) : !rooms.data ? (
        showSkeleton && (
          <Skeleton>
            <SkeletonBlock height={44} />
            <SkeletonBlock height={44} />
          </Skeleton>
        )
      ) : (
        rooms.data.map((room) => (
          <ListRow
            key={room.id}
            current={selectedId === room.id}
            mainData={{ 'data-testid': 'room-option' }}
            title={room.name}
            description={room.address ?? undefined}
            trailing={selectedId === room.id ? <Check size={20} aria-hidden="true" /> : undefined}
            noChevron
            onClick={() => onPick({ id: room.id, name: room.name })}
          />
        ))
      )}
      <div className={styles.sheetMore}>
        <Button variant="text" onClick={onRegister}>
          새 연습실 등록
        </Button>
      </div>
    </div>
  );
}

function useRoomForm() {
  return useOdoForm({
    schema: roomFormSchema,
    defaultValues: { name: '', address: '', password: '', rentalFee: '', memo: '' },
  });
}

/** 새 연습실 입력칸. 입력칸과 서버 오류 처리는 연습실 등록 화면과 같다 */
function RoomForm({
  teamId,
  form,
  onRegistered,
}: {
  teamId: number;
  form: ReturnType<typeof useRoomForm>;
  onRegistered: (room: PickedRoom) => void;
}) {
  const queryClient = useQueryClient();
  const [failure, setFailure] = useState<RoomFailure | null>(null);

  async function submit(values: z.output<typeof roomFormSchema>) {
    setFailure(null);
    try {
      const created = await createRoom(teamId, values);
      await queryClient.invalidateQueries({ queryKey: practiceRoomsQuery(teamId).queryKey });
      onRegistered({ id: created.id, name: created.name });
    } catch (error) {
      const result = applyRoomError(form.setError as never, error);
      if (result.kind !== 'field') setFailure(result);
    }
  }

  return (
    <Form form={form} onSubmit={submit}>
      <RoomFields />
      <div className={styles.sheetActions}>
        {failure?.kind === 'message' && <ActionError message={failure.message} />}
        {failure?.kind === 'other' && <ActionError error={failure.error} />}
        <Button variant="primary" type="submit" block pending={form.formState.isSubmitting}>
          등록
        </Button>
      </div>
    </Form>
  );
}
