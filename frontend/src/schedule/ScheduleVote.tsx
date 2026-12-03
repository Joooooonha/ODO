import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { ActionError } from '../ui/ActionError';
import { Button } from '../ui/Button';
import { Section } from '../ui/Section';
import { Spinner } from '../ui/Spinner';
import { StatusChip, type ChipTone } from '../ui/StatusChip';
import { formatDeadline } from '../time/format';
import { useNow } from '../ui/useNow';
import {
  getVoteResult,
  postVote,
  schedulesKey,
  scheduleQuery,
  type ScheduleDetail,
  type Vote,
  type VoteResult,
} from './scheduleApi';
import { formatHeadcount } from './scheduleText';
import styles from './schedule.module.css';

/** 결과를 처음 묻기까지 기다리는 시간(서버가 접수한 투표를 처리하는 데 걸리는 시간) */
const FIRST_POLL_MS = 4_000;
const POLL_MS = 1_000;
/** 접수 뒤 결과를 기다리는 한도 */
const GIVE_UP_MS = 15_000;

type Phase =
  | { kind: 'idle' }
  | { kind: 'sending'; choice: Vote }
  | { kind: 'failed'; choice: Vote; error: unknown }
  | { kind: 'waiting'; choice: Vote; requestId: number; delay: number; attempt: number }
  | { kind: 'timeout'; choice: Vote; requestId: number }
  /** base: 결과를 받을 때 화면이 쓰던 일정, fresh: 그 직후 다시 읽은 일정(화면의 데이터가 아직 안 바뀌었을 때 대신 보여 준다) */
  | { kind: 'done'; result: VoteResult; base: ScheduleDetail; fresh: ScheduleDetail | undefined };

interface Outcome {
  text: string;
  tone: ChipTone;
  note: string | null;
}

/** 처리가 끝난 투표 결과를 칩과 안내 문구로. NOT_VOTING_SCHEDULE은 보여 줄 것이 없다 */
function outcomeOf(result: VoteResult): Outcome | null {
  if (result.status === 'CONFIRMED') {
    return result.choice === 'YES'
      ? { text: '참여 확정', tone: 'success', note: '마감 전까지 바꿀 수 있어요' }
      : { text: '불참', tone: 'neutral', note: '마감 전까지 바꿀 수 있어요' };
  }
  if (result.status === 'FULL') {
    return { text: '정원 마감', tone: 'warning', note: '정원이 다 찼어요. 자리가 나면 다시 투표할 수 있어요' };
  }
  if (result.reason === 'VOTING_CLOSED') {
    return { text: '투표 마감됨', tone: 'warning', note: '마감이 지나 반영되지 않았어요' };
  }
  if (result.reason === 'NOT_OPTIONAL_PARTICIPANT') {
    return { text: '반영되지 않음', tone: 'warning', note: '팀장이 내 참여 상태를 바꿔서 반영되지 않았어요' };
  }
  if (result.reason === 'SCHEDULE_NOT_FOUND') {
    return { text: '반영되지 않음', tone: 'warning', note: '삭제된 일정이에요' };
  }
  return null;
}

/** 참여 투표 묶음. 선택 참여자에게만 보인다. 03_Schedule_spec.md 화면 섹션의 "투표" */
export function ScheduleVote({ schedule: loaded }: { schedule: ScheduleDetail }) {
  const queryClient = useQueryClient();
  const now = useNow();
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  const schedule = phase.kind === 'done' && phase.base === loaded && phase.fresh ? phase.fresh : loaded;
  const mounted = useRef(true);
  const loadedRef = useRef(loaded);
  useEffect(() => {
    loadedRef.current = loaded;
  });
  const { id: scheduleId, teamId } = loaded;
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const waiting = phase.kind === 'waiting';
  const busy = phase.kind === 'sending' || waiting;

  // 접수된 투표의 결과를 4초 뒤부터 1초마다 묻는다. 15초가 지나도 PENDING이면 멈추고 사람이 다시 묻게 한다
  useEffect(() => {
    if (phase.kind !== 'waiting') return;
    const { requestId, choice, delay } = phase;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const giveUp = setTimeout(() => {
      stopped = true;
      clearTimeout(timer);
      setPhase({ kind: 'timeout', choice, requestId });
    }, GIVE_UP_MS);

    const poll = async () => {
      let result: VoteResult | null = null;
      try {
        result = await getVoteResult(requestId);
      } catch {
        // 일시적인 오류는 다음 차례에 다시 묻는다
      }
      if (stopped) return;
      if (result && result.status !== 'PENDING') {
        stopped = true;
        clearTimeout(giveUp);
        // 상세의 인원과 내 투표를 맞추고, 첫 화면의 할 일과 목록의 칩도 새로 읽는다
        void queryClient.invalidateQueries({ queryKey: ['home'] });
        void queryClient.invalidateQueries({ queryKey: schedulesKey(teamId) });
        // 인원과 내 투표를 맞춘 뒤에 결과를 보여 준다(칩과 인원이 어긋나 보이지 않게)
        const fresh = await queryClient
          .fetchQuery({ ...scheduleQuery(scheduleId), staleTime: 0 })
          .catch(() => undefined);
        if (mounted.current) setPhase({ kind: 'done', result, base: loadedRef.current, fresh });
        return;
      }
      timer = setTimeout(() => void poll(), POLL_MS);
    };
    timer = setTimeout(() => void poll(), delay);

    return () => {
      stopped = true;
      clearTimeout(timer);
      clearTimeout(giveUp);
    };
  }, [phase, queryClient, scheduleId, teamId]);

  async function send(choice: Vote) {
    setPhase({ kind: 'sending', choice });
    try {
      const receipt = await postVote(schedule.id, choice);
      if (!mounted.current) return;
      setPhase({ kind: 'waiting', choice, requestId: receipt.requestId, delay: FIRST_POLL_MS, attempt: 0 });
    } catch (error) {
      if (mounted.current) setPhase({ kind: 'failed', choice, error });
    }
  }

  function choose(choice: Vote) {
    // 지금 선택된 것을 다시 누르면 아무것도 하지 않는다
    if (busy || schedule.myVote === choice) return;
    void send(choice);
  }

  const deadline = schedule.voteDeadline ? formatDeadline(schedule.voteDeadline, now) : null;
  const count = (
    <span data-testid="vote-count" className={styles.count}>
      {formatHeadcount(schedule.confirmedCount, schedule.capacity)}
    </span>
  );

  if (schedule.votingClosed) {
    const mine = schedule.myVote === 'YES' ? '참여' : schedule.myVote === 'NO' ? '불참' : '투표하지 않았어요';
    return (
      <Section title="참여 투표" aside={count}>
        <div className={styles.voteClosed}>
          <p className={styles.voteClosedText}>투표가 마감됐어요</p>
          <span data-testid="vote-result" className={styles.voteClosedText}>
            {mine}
          </span>
        </div>
      </Section>
    );
  }

  const outcome = phase.kind === 'done' ? outcomeOf(phase.result) : null;
  return (
    <Section title="참여 투표" aside={count}>
      <div className={styles.voteInfo}>
        {deadline && (
          <span data-testid="vote-deadline" data-urgent={deadline.urgent} className={styles.deadline}>
            {deadline.text}
          </span>
        )}
        <span data-testid="vote-capacity">
          {schedule.capacity === null ? '인원 제한 없음' : `먼저 투표한 ${schedule.capacity}명까지`}
        </span>
      </div>
      <div className={styles.voteChoices}>
        <Button
          variant={schedule.myVote === 'YES' ? 'primary' : 'secondary'}
          aria-pressed={schedule.myVote === 'YES'}
          disabled={busy}
          onClick={() => choose('YES')}
        >
          참여
        </Button>
        <Button
          variant={schedule.myVote === 'NO' ? 'primary' : 'secondary'}
          aria-pressed={schedule.myVote === 'NO'}
          disabled={busy}
          onClick={() => choose('NO')}
        >
          불참
        </Button>
      </div>
      <div className={styles.voteStatus}>
        {busy && (
          <p role="status" className={styles.voteWaiting}>
            <Spinner size={16} />
            확인하는 중
          </p>
        )}
        {phase.kind === 'failed' && (
          <>
            <ActionError error={phase.error} />
            <Button variant="secondary" size="small" onClick={() => void send(phase.choice)}>
              다시 투표하기
            </Button>
          </>
        )}
        {phase.kind === 'timeout' && (
          <>
            <p className={styles.voteNote}>결과를 아직 받지 못했어요. 잠시 뒤 다시 확인해 주세요</p>
            <Button
              variant="secondary"
              size="small"
              onClick={() =>
                setPhase({
                  kind: 'waiting',
                  choice: phase.choice,
                  requestId: phase.requestId,
                  delay: 0,
                  attempt: Date.now(),
                })
              }
            >
              다시 불러오기
            </Button>
          </>
        )}
        {outcome && (
          <>
            <span data-testid="vote-result-chip" data-tone={outcome.tone}>
              <StatusChip tone={outcome.tone}>{outcome.text}</StatusChip>
            </span>
            {outcome.note && <p className={styles.voteNote}>{outcome.note}</p>}
          </>
        )}
      </div>
    </Section>
  );
}
