import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { useState } from 'react';
import type { z } from 'zod';
import { ApiError } from '../api/http';
import { practiceRoomsQuery } from '../team/teamApi';
import { ActionError } from '../ui/ActionError';
import { Button } from '../ui/Button';
import { Form, useOdoForm } from '../ui/form/Form';
import { TextArea } from '../ui/form/TextArea';
import { TextField } from '../ui/form/TextField';
import { ListRow } from '../ui/ListRow';
import { LoadFailed } from '../ui/LoadFailed';
import { Sheet } from '../ui/Sheet';
import { Skeleton, SkeletonBlock } from '../ui/Skeleton';
import { useDelayedVisible } from '../ui/useDelayedVisible';
import { createRoom } from './scheduleApi';
import { RENTAL_FEE_ERROR, ROOM_MEMO_ERROR, ROOM_TEXT_ERROR, roomFormSchema } from './roomInput';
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

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={registering ? '새 연습실 등록' : '장소 고르기'}
      onBack={registering ? () => setRegistering(false) : undefined}
      // 닫힌 뒤에 목록으로 되돌린다(닫히는 동안 제목이 바뀌지 않게)
      onOpenChangeComplete={(isOpen) => {
        if (!isOpen) setRegistering(false);
      }}
    >
      {/* 시트는 일정 입력 폼의 React 트리 안에 있어, 안쪽 폼의 제출이 바깥 폼으로 올라가지 않게 막는다 */}
      <div onSubmit={(event) => event.stopPropagation()}>
        {registering ? (
          <RoomForm
            teamId={teamId}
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

/** 새 연습실 입력칸. 연습실 등록 화면(일정 3)도 같은 칸을 쓴다 */
function RoomForm({ teamId, onRegistered }: { teamId: number; onRegistered: (room: PickedRoom) => void }) {
  const queryClient = useQueryClient();
  const form = useOdoForm({
    schema: roomFormSchema,
    defaultValues: { name: '', address: '', password: '', rentalFee: '', memo: '' },
  });
  const [error, setError] = useState<unknown>(null);
  const [forbidden, setForbidden] = useState(false);

  async function submit(values: z.output<typeof roomFormSchema>) {
    setError(null);
    setForbidden(false);
    try {
      const created = await createRoom(teamId, values);
      await queryClient.invalidateQueries({ queryKey: practiceRoomsQuery(teamId).queryKey });
      onRegistered({ id: created.id, name: created.name });
    } catch (failure) {
      const code = failure instanceof ApiError ? failure.code : null;
      const fields: Record<string, [string, string]> = {
        INVALID_PRACTICE_ROOM_NAME: ['name', ROOM_TEXT_ERROR],
        INVALID_PRACTICE_ROOM_ADDRESS: ['address', ROOM_TEXT_ERROR],
        INVALID_PRACTICE_ROOM_PASSWORD: ['password', ROOM_TEXT_ERROR],
        INVALID_RENTAL_FEE: ['rentalFee', RENTAL_FEE_ERROR],
        INVALID_PRACTICE_ROOM_MEMO: ['memo', ROOM_MEMO_ERROR],
      };
      const hit = code ? fields[code] : undefined;
      if (hit) form.setError(hit[0], { message: hit[1] }, { shouldFocus: true });
      else if (code === 'NOT_TEAM_LEADER') setForbidden(true);
      else setError(failure);
    }
  }

  return (
    <Form form={form} onSubmit={submit}>
      <TextField name="name" label="이름" placeholder="합정 A룸" maxLength={50} />
      <TextField name="address" label="주소" maxLength={50} />
      {/* 팀이 함께 쓰는 출입 번호라 글자를 가리지 않는다 */}
      <TextField name="password" label="비밀번호" maxLength={50} />
      <TextField name="rentalFee" label="대관비" unit="원" inputMode="numeric" />
      <TextArea name="memo" label="메모" maxLength={300} />
      <div className={styles.sheetActions}>
        {forbidden && <ActionError message="이 일을 할 권한이 없어요" />}
        {error !== null && <ActionError error={error} />}
        <Button variant="primary" type="submit" block pending={form.formState.isSubmitting}>
          등록
        </Button>
      </div>
    </Form>
  );
}
