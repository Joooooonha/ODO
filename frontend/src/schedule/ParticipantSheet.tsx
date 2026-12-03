import { useQueryClient } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { useState } from 'react';
import { ApiError } from '../api/http';
import { memberLabel } from '../team/teamApi';
import { ActionError } from '../ui/ActionError';
import { Button } from '../ui/Button';
import { ListRow } from '../ui/ListRow';
import { Sheet } from '../ui/Sheet';
import { showToast } from '../ui/toast';
import {
  changeParticipantStatus,
  participantsKey,
  scheduleKey,
  schedulesKey,
  type MyStatus,
  type Participant,
} from './scheduleApi';
import styles from './participants.module.css';

interface ParticipantSheetProps {
  scheduleId: number;
  teamId: number;
  votingEnabled: boolean;
  participant: Participant;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenChangeComplete: (open: boolean) => void;
  /** 목록이 달라졌다고 서버가 알려 줘 다시 읽어야 할 때 */
  onStale: () => void;
}

type Failure = { kind: 'message'; message: string } | { kind: 'other'; error: unknown };

/** 상태 바꾸기 시트(팀장). 03_Schedule_spec.md 화면 섹션의 "참여자 목록" */
export function ParticipantSheet({
  scheduleId,
  teamId,
  votingEnabled,
  participant,
  open,
  onOpenChange,
  onOpenChangeComplete,
  onStale,
}: ParticipantSheetProps) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<MyStatus>(participant.status);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const options: { value: MyStatus; label: string }[] = [
    { value: 'REQUIRED', label: '필수' },
    votingEnabled ? { value: 'OPTIONAL', label: '선택' } : { value: 'EXCLUDED', label: '제외' },
  ];

  // 투표 일정에서만, 바뀔 때의 영향을 알린다
  const hint =
    !votingEnabled || status === participant.status
      ? null
      : status === 'REQUIRED'
        ? '참여로 투표했다면 투표가 지워지고 자리가 하나 나요'
        : '투표 전으로 시작해요. 마감이 지났으면 투표할 수 없어요';

  async function apply() {
    setPending(true);
    setFailure(null);
    try {
      await changeParticipantStatus(scheduleId, participant.accountId, status);
      // 일정 상세와 목록의 인원은 이 화면에서 보이지 않으니 표시만 해 두고, 보러 갈 때 새로 읽는다
      for (const queryKey of [scheduleKey(scheduleId), schedulesKey(teamId), ['home']]) {
        void queryClient.invalidateQueries({ queryKey, refetchType: 'none' });
      }
      void queryClient.invalidateQueries({ queryKey: participantsKey(scheduleId) });
      onOpenChange(false);
      showToast('참여 상태를 바꿨어요');
    } catch (error) {
      const code = error instanceof ApiError ? error.code : null;
      if (code === 'INVALID_STATUS' || code === 'PARTICIPANT_NOT_FOUND') {
        // 목록이 달라졌으니 시트를 닫고 다시 읽는다
        onStale();
        onOpenChange(false);
      } else if (code === 'SCHEDULE_ENDED') {
        void queryClient.invalidateQueries({ queryKey: scheduleKey(scheduleId) });
        setFailure({ kind: 'message', message: '끝난 일정은 바꿀 수 없어요' });
      } else if (code === 'NOT_TEAM_LEADER') {
        setFailure({ kind: 'message', message: '이 일을 할 권한이 없어요' });
      } else {
        setFailure({ kind: 'other', error });
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      onOpenChangeComplete={onOpenChangeComplete}
      title={memberLabel(participant)}
      footer={
        <div className={styles.sheetActions}>
          {failure?.kind === 'message' && <ActionError message={failure.message} />}
          {failure?.kind === 'other' && <ActionError error={failure.error} />}
          <Button
            variant="primary"
            block
            pending={pending}
            disabled={status === participant.status}
            onClick={() => void apply()}
          >
            상태 바꾸기
          </Button>
        </div>
      }
    >
      <div>
        {options.map((option) => (
          <ListRow
            key={option.value}
            current={status === option.value}
            mainData={{ 'data-testid': 'status-option' }}
            title={option.label}
            trailing={status === option.value ? <Check size={20} aria-hidden="true" /> : undefined}
            noChevron
            onClick={() => setStatus(option.value)}
          />
        ))}
        {hint && (
          <p data-testid="status-hint" className={styles.hint}>
            {hint}
          </p>
        )}
      </div>
    </Sheet>
  );
}
