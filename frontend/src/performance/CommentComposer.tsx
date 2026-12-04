import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useImperativeHandle, useRef, useState, type Ref, type RefObject } from 'react';
import { ApiError } from '../api/http';
import { errorMessage } from '../api/errorMessage';
import { formatVideoTime } from '../time/format';
import { BottomAction } from '../ui/BottomAction';
import { Button } from '../ui/Button';
import { FieldError } from '../ui/form/FieldError';
import { focusKeyboardProxy } from '../ui/keyboardProxy';
import { Sheet } from '../ui/Sheet';
import { showToast } from '../ui/toast';
import { DESKTOP_QUERY, useMediaQuery } from '../ui/useMediaQuery';
import { COMMENT_MAX, countVisibleChars, validateComment } from './commentInput';
import { useClockSecond, type PlayerClock, type PlayerHandle } from './playerClock';
import { createThread, replyToThread, threadsQuery, type VideoComment, type VideoThread } from './practiceVideoApi';
import styles from './commentComposer.module.css';

export interface ComposerHandle {
  /** 스레드에 답한다(휴대폰은 시트를 열고, PC는 입력 영역을 답 모드로 바꾼다) */
  reply: (thread: VideoThread) => void;
}

interface CommentComposerProps {
  videoId: number;
  clock: PlayerClock;
  player: RefObject<PlayerHandle | null>;
  /** 새 스레드나 답을 보냈다. 그 스레드를 펼치고 보이게 한다 */
  onSent: (threadId: number) => void;
  ref?: Ref<ComposerHandle>;
}

type Target = { kind: 'comment' } | { kind: 'reply'; threadId: number; position: number };

/** 서버가 거절한 이유를 화면 문구로 */
function rejectionMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'INVALID_COMMENT_CONTENT') return '1~300자로 써 주세요';
    if (error.code === 'PRACTICE_VIDEO_NOT_FOUND' || error.code === 'PRACTICE_VIDEO_THREAD_NOT_FOUND')
      return '영상이 삭제되어 코멘트를 달 수 없어요';
  }
  return errorMessage(error);
}

/** 새 스레드를 시점 순서에 맞는 자리에(같은 시점이면 뒤에) 넣는다 */
function insertThread(list: VideoThread[], thread: VideoThread): VideoThread[] {
  const at = list.findLastIndex((other) => other.positionSeconds <= thread.positionSeconds) + 1;
  return [...list.slice(0, at), thread, ...list.slice(at)];
}

/**
 * 코멘트와 답 쓰기. 08_PracticeVideo_spec.md "코멘트 시트", "영상 상세 (PC)".
 * 휴대폰: 아래 고정 버튼 "m:ss에 코멘트"를 누르면 영상을 멈추고 시트를 연다. 답은 같은 시트이고 영상은 멈추지 않는다.
 * PC: 코멘트 열 맨 아래의 입력 영역. 입력칸에 포커스가 가면 영상을 멈추고 그때의 시점을 잡는다.
 * 쓰던 글은 이 화면에 있는 동안 남기고, 시점은 열 때마다 새로 잡는다.
 */
export function CommentComposer({ videoId, clock, player, onSent, ref }: CommentComposerProps) {
  const desktop = useMediaQuery(DESKTOP_QUERY);
  const queryClient = useQueryClient();
  const second = useClockSecond(clock);
  const fieldId = useId();
  const textarea = useRef<HTMLTextAreaElement>(null);
  /** 휴대폰에서 시트를 열 때 키보드를 올리려고 둔 임시 입력칸을 치우는 함수 */
  const releaseProxy = useRef<(() => void) | null>(null);
  // 화면을 떠나면 임시 입력칸이 남지 않게 치운다
  useEffect(() => () => releaseProxy.current?.(), []);

  const [target, setTarget] = useState<Target>({ kind: 'comment' });
  const [open, setOpen] = useState(false);
  // 시트를 열거나 입력칸에 포커스를 둘 때 잡은 시점. 비어 있으면 지금 재생 위치를 따라간다(PC)
  const [captured, setCaptured] = useState<number | null>(null);
  const [drafts, setDrafts] = useState<{ comment: string; replies: Record<number, string> }>({
    comment: '',
    replies: {},
  });
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [rejection, setRejection] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const isReply = target.kind === 'reply';
  const draft = isReply ? (drafts.replies[target.threadId] ?? '') : drafts.comment;
  const kind = isReply ? 'reply' : 'comment';
  const label = isReply ? '답' : '코멘트';
  const chipTime = captured ?? second;

  function clearErrors() {
    setFieldError(null);
    setRejection(null);
  }

  function setDraft(value: string) {
    setDrafts((current) =>
      target.kind === 'reply'
        ? { ...current, replies: { ...current.replies, [target.threadId]: value } }
        : { ...current, comment: value },
    );
    // 다시 쓰기 시작하면 앞의 안내는 지운다
    clearErrors();
  }

  /** 영상을 멈추고 지금 시점을 잡는다 */
  function capture() {
    player.current?.pause();
    setCaptured(Math.floor(clock.get()));
  }

  useImperativeHandle(ref, () => ({
    reply(thread) {
      clearErrors();
      setTarget({ kind: 'reply', threadId: thread.id, position: thread.positionSeconds });
      if (!desktop) {
        releaseProxy.current = focusKeyboardProxy();
        setOpen(true);
      }
    },
  }));

  // PC에서 "답하기"를 누르면 바로 쓸 수 있게 입력칸에 포커스를 둔다
  useEffect(() => {
    if (desktop && target.kind === 'reply') textarea.current?.focus();
  }, [desktop, target]);

  function openSheet() {
    releaseProxy.current = focusKeyboardProxy();
    capture();
    clearErrors();
    setTarget({ kind: 'comment' });
    setOpen(true);
  }

  async function submit() {
    clearErrors();
    const problem = validateComment(draft, kind);
    if (problem) {
      setFieldError(problem);
      return;
    }
    const content = draft.trim();
    setSending(true);
    try {
      const key = threadsQuery(videoId).queryKey;
      let threadId: number;
      if (target.kind === 'reply') {
        const comment = await replyToThread(target.threadId, { content });
        threadId = target.threadId;
        appendReply(threadId, comment);
      } else {
        const thread = await createThread(videoId, {
          positionSeconds: captured ?? Math.floor(clock.get()),
          content,
        });
        threadId = thread.id;
        if (queryClient.getQueryData(key)) {
          queryClient.setQueryData<VideoThread[]>(key, (list) => insertThread(list ?? [], thread));
        } else {
          void queryClient.invalidateQueries({ queryKey: key });
        }
      }
      // 보낸 글은 지우고 새 코멘트 입력으로 돌아간다
      setDrafts((current) =>
        target.kind === 'reply'
          ? { ...current, replies: { ...current.replies, [target.threadId]: '' } }
          : { ...current, comment: '' },
      );
      setTarget({ kind: 'comment' });
      setCaptured(null);
      setOpen(false);
      showToast(target.kind === 'reply' ? '답을 달았어요' : '코멘트를 달았어요');
      onSent(threadId);
    } catch (error) {
      setRejection(rejectionMessage(error));
    } finally {
      setSending(false);
    }
  }

  function appendReply(threadId: number, comment: VideoComment) {
    const key = threadsQuery(videoId).queryKey;
    if (!queryClient.getQueryData(key)) {
      void queryClient.invalidateQueries({ queryKey: key });
      return;
    }
    queryClient.setQueryData<VideoThread[]>(key, (list) =>
      (list ?? []).map((thread) =>
        thread.id === threadId ? { ...thread, comments: [...thread.comments, comment] } : thread,
      ),
    );
  }

  const count = countVisibleChars(draft);
  const submitLabel = isReply ? '답 달기' : '코멘트 달기';

  const fields = (
    <div className={styles.fields}>
      {target.kind === 'reply' ? (
        <div className={styles.contextRow}>
          <p data-testid="reply-target" className={styles.replyTarget}>
            {`${formatVideoTime(target.position)} 스레드에 답하는 중`}
          </p>
          {desktop && (
            <Button variant="text" size="small" onClick={() => setTarget({ kind: 'comment' })}>
              답 취소
            </Button>
          )}
        </div>
      ) : (
        <p className={styles.contextRow}>
          <span data-testid="time-chip" className={styles.chip}>
            {formatVideoTime(chipTime)}
          </span>
        </p>
      )}
      <textarea
        ref={textarea}
        id={fieldId}
        aria-label={label}
        rows={desktop ? 2 : 3}
        value={draft}
        placeholder={isReply ? undefined : '앞줄은 반 박자 빠르게 맞춰 주세요'}
        className={styles.textarea}
        aria-invalid={fieldError ? true : undefined}
        aria-describedby={fieldError ? `${fieldId}-error` : undefined}
        onFocus={() => {
          releaseProxy.current?.();
          releaseProxy.current = null;
          // PC: 새 코멘트를 쓰려고 입력칸에 들어오면 영상을 멈추고 그 시점을 잡는다
          if (desktop && target.kind === 'comment') capture();
        }}
        onChange={(event) => setDraft(event.target.value)}
      />
      <div className={styles.below}>
        <FieldError id={`${fieldId}-error`} message={fieldError ?? undefined} />
        <span data-testid="char-count" data-limit={count > COMMENT_MAX || undefined} className={styles.count}>
          {count}/{COMMENT_MAX}
        </span>
      </div>
    </div>
  );

  const sendArea = (
    <>
      {rejection && <FieldError id={`${fieldId}-rejection`} message={rejection} />}
      <Button variant="primary" block pending={sending} onClick={() => void submit()}>
        {submitLabel}
      </Button>
    </>
  );

  if (desktop) {
    return (
      <div data-testid="comment-composer" className={styles.composer}>
        {fields}
        <div className={styles.send}>{sendArea}</div>
      </div>
    );
  }

  return (
    <>
      <BottomAction screen="white">
        <Button variant="primary" block onClick={openSheet}>
          <span data-testid="comment-time" data-tabular="true" className={styles.tabular}>
            {formatVideoTime(second)}
          </span>
          에 코멘트
        </Button>
      </BottomAction>
      <Sheet
        open={open}
        onOpenChange={setOpen}
        title={label}
        initialFocus={textarea}
        footer={<div className={styles.send}>{sendArea}</div>}
      >
        {fields}
      </Sheet>
    </>
  );
}
