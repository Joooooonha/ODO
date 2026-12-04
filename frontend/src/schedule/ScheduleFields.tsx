import { useEffect, useState } from 'react';
import { useController, useFormContext, useWatch } from 'react-hook-form';
import { DateField } from '../ui/form/DateField';
import { DurationField } from '../ui/form/DurationField';
import { TextArea } from '../ui/form/TextArea';
import { TextField } from '../ui/form/TextField';
import { TimeField } from '../ui/form/TimeField';
import { ToggleField } from '../ui/form/ToggleField';
import { PickRow } from './PickRow';
import { RequiredSheet } from './RequiredSheet';
import { RoomSheet } from './RoomSheet';
import { defaultVoteDeadline, endsAtText, parseDateTime, toDateTimeValues } from './scheduleInput';
import styles from './scheduleForm.module.css';

/** 일정 입력칸의 값. 폼 안에서 칸 이름으로 쓴다 */
export interface ScheduleFormValues {
  title: string;
  date: string;
  time: string;
  duration: number;
  roomId: number | null;
  roomName: string;
  memo: string;
  votingEnabled: boolean;
  voteDate: string;
  voteTime: string;
  deadlineTouched: boolean;
  capacity: string;
  requiredIds: number[];
}

interface ScheduleFieldsProps {
  teamId: number;
  mode: 'create' | 'edit';
  /** 수정에서 투표 일정의 마감 칸을 보이는지: editable(마감 전), closed(마감 뒤), none(투표 없음). 만들기는 토글이 정한다 */
  voting?: 'editable' | 'closed' | 'none';
}

/** 일정 만들기와 수정이 함께 쓰는 입력칸(폼 안에서 쓴다). 시트는 폼 밖에 둬서 시트의 입력이 이 폼으로 제출되지 않게 한다 */
export function ScheduleFields({ teamId, mode, voting = 'none' }: ScheduleFieldsProps) {
  const { control } = useFormContext<ScheduleFormValues>();
  const [date, time, duration] = useWatch({ control, name: ['date', 'time', 'duration'] });
  const hint = endsAtText(date, time, duration, new Date());

  return (
    <>
      <TextField name="title" label="제목" placeholder="자유 연습" maxLength={50} />
      <DateField name="date" label="날짜" />
      <TimeField name="time" label="시작" />
      <DurationField
        name="duration"
        label="연습 시간"
        hint={
          hint && (
            <p data-testid="end-hint" className={styles.endHint}>
              {hint}
            </p>
          )
        }
      />
      <PlaceRow teamId={teamId} />
      <TextArea name="memo" label="메모 (선택)" maxLength={300} />
      {mode === 'create' ? <CreateVoting teamId={teamId} /> : <EditVoting voting={voting} />}
    </>
  );
}

function PlaceRow({ teamId }: { teamId: number }) {
  const [open, setOpen] = useState(false);
  const { setValue } = useFormContext<ScheduleFormValues>();
  const { field, fieldState } = useController<ScheduleFormValues, 'roomId'>({ name: 'roomId' });
  const name = useWatch<ScheduleFormValues, 'roomName'>({ name: 'roomName' });
  return (
    <>
      <PickRow
        label="장소"
        value={field.value === null ? '고르기' : name}
        onClick={() => setOpen(true)}
        error={fieldState.error?.message}
        errorId="place-error"
      />
      <RoomSheet
        teamId={teamId}
        open={open}
        onOpenChange={setOpen}
        selectedId={field.value}
        onPick={(room) => {
          field.onChange(room?.id ?? null);
          setValue('roomName', room?.name ?? '', { shouldDirty: true });
        }}
      />
    </>
  );
}

/** 마감과 정원 칸. 마감을 사용자가 고르지 않았으면 보이는 값은 미리보기라 보내지 않는다 */
function DeadlineFields({ followStart }: { followStart: boolean }) {
  const { control, getValues, setValue, watch } = useFormContext<ScheduleFormValues>();
  const [date, time, touched] = useWatch({ control, name: ['date', 'time', 'deadlineTouched'] });

  // 사용자가 마감을 직접 고르면 그때부터는 시작이 바뀌어도 그대로 둔다. 코드로 채우는 값(setValue)은 type이 없다
  useEffect(() => {
    const subscription = watch((_values, info) => {
      if (info.type === 'change' && (info.name === 'voteDate' || info.name === 'voteTime')) {
        setValue('deadlineTouched', true);
      }
    });
    return () => subscription.unsubscribe();
  }, [watch, setValue]);

  // 손대기 전까지는 시작이 바뀔 때 기본값(만든 시점 24시간 뒤, 시작이 더 이르면 시작)으로 다시 채운다
  useEffect(() => {
    if (!followStart || touched) return;
    const start = parseDateTime(date, time);
    if (start === null) return;
    const next = toDateTimeValues(defaultVoteDeadline(new Date(), new Date(start)));
    if (getValues('voteDate') !== next.date) setValue('voteDate', next.date);
    if (getValues('voteTime') !== next.time) setValue('voteTime', next.time);
  }, [followStart, touched, date, time, getValues, setValue]);

  return (
    <>
      <DateField name="voteDate" label="투표 마감 날짜" />
      <TimeField name="voteTime" label="투표 마감 시각" />
      <TextField
        name="capacity"
        label="투표로 받을 인원"
        unit="명"
        inputMode="numeric"
        description="필수 참여자는 세지 않아요. 비워 두면 제한이 없어요"
      />
    </>
  );
}

function CreateVoting({ teamId }: { teamId: number }) {
  const enabled = useWatch<ScheduleFormValues, 'votingEnabled'>({ name: 'votingEnabled' });
  return (
    <>
      <div className={styles.votingGroup}>
        <p className={styles.votingHint}>만든 뒤에는 바꿀 수 없어요</p>
        <ToggleField
          name="votingEnabled"
          label="참여 투표 받기"
          description={
            enabled
              ? '팀원은 모두 선택 참여자가 되고, 마감 전까지 참여와 불참을 골라요'
              : '팀원은 모두 제외로 시작하고, 필수 참여자만 참여해요'
          }
        />
        {enabled && <DeadlineFields followStart />}
      </div>
      <RequiredRow teamId={teamId} />
    </>
  );
}

function EditVoting({ voting }: { voting: 'editable' | 'closed' | 'none' }) {
  return (
    <>
      {voting === 'editable' && <DeadlineFields followStart={false} />}
      {voting === 'closed' && <p className={styles.closedNote}>투표가 마감되어 마감과 정원은 바꿀 수 없어요</p>}
      <p className={styles.participantsNote}>참여자 상태는 참여자 목록에서 바꿀 수 있어요</p>
    </>
  );
}

function RequiredRow({ teamId }: { teamId: number }) {
  const [open, setOpen] = useState(false);
  const { field } = useController<ScheduleFormValues, 'requiredIds'>({ name: 'requiredIds' });
  return (
    <>
      <PickRow
        label="필수 참여자"
        value={`${field.value.length}명`}
        onClick={() => setOpen(true)}
        description="공연 명단을 불러와 한 번에 고를 수 있어요"
      />
      <RequiredSheet teamId={teamId} open={open} onOpenChange={setOpen} value={field.value} onApply={field.onChange} />
    </>
  );
}
