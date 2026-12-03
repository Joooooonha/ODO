import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { useState } from 'react';
import { errorMessage } from '../api/errorMessage';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { ProgressBar } from '../ui/ProgressBar';
import { StatusChip } from '../ui/StatusChip';
import { showToast } from '../ui/toast';
import { deleteVideo, videosKey, type PracticeVideoItem } from './practiceVideoApi';
import { dismissUpload, retryComplete, retrySend, useRetryDraft, type UploadEntry } from './uploadStore';
import styles from './video.module.css';

const FAILURE_NOTE: Record<NonNullable<UploadEntry['failure']>, string> = {
  send: '파일을 올리지 못했어요',
  complete: '파일은 올라갔어요. 확인만 다시 하면 돼요',
  expired: '올리는 시간이 지났어요. 처음부터 다시 올려 주세요',
  mismatch: '올린 파일이 달라요. 처음부터 다시 올려 주세요',
  'not-director': '이 공연의 디렉터가 아니라 올릴 수 없어요',
};

/** 이 기기에서 올리는 영상의 행: 진행률, 마무리, 실패 세 가지. 08_PracticeVideo_spec.md "영상 목록" */
export function UploadEntryRow({ entry }: { entry: UploadEntry }) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    try {
      await action();
    } catch (error) {
      showToast(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function reupload() {
    if (entry.file) return retrySend(queryClient, entry.id);
    // 앱을 다시 열어 파일이 없으면 곡, 제목, 설명을 채운 올리기 화면을 연다
    useRetryDraft.setState({ draft: { songId: entry.songId, title: entry.title, description: entry.description } });
    await dismissUpload(queryClient, entry.id);
    await router.navigate({ href: `/teams/${entry.teamId}/performances/${entry.performanceId}/videos/new` });
  }

  const failed = entry.phase === 'failed';
  const failure = entry.failure;
  return (
    <div className={styles.upload}>
      <div className={styles.uploadHead}>
        <span className={styles.uploadTitle}>{entry.title}</span>
        <span className={styles.uploadStatus}>
          <StatusChip tone={failed ? 'danger' : 'neutral'}>{failed ? '업로드 실패' : '업로드 중'}</StatusChip>
          {!failed && <span className={styles.percent}>{entry.percent}%</span>}
        </span>
      </div>
      {!failed && <ProgressBar value={entry.percent} label="업로드 진행률" />}
      {entry.phase === 'finishing' && <p className={styles.note}>마무리하는 중</p>}
      {entry.phase === 'sending' && (
        <p className={styles.note}>올리는 동안 다른 앱으로 가거나 화면을 끄면 끊길 수 있어요</p>
      )}
      {failed && failure && <p className={styles.note}>{FAILURE_NOTE[failure]}</p>}
      {failed && failure && (
        <div className={styles.uploadActions}>
          {failure === 'complete' && (
            <Button variant="secondary" disabled={busy} onClick={() => run(() => retryComplete(queryClient, entry.id))}>
              다시 시도
            </Button>
          )}
          {(failure === 'send' || failure === 'expired' || failure === 'mismatch') && (
            <Button variant="secondary" disabled={busy} onClick={() => run(reupload)}>
              다시 올리기
            </Button>
          )}
          {failure === 'not-director' && (
            <Button variant="text" disabled={busy} onClick={() => run(() => dismissUpload(queryClient, entry.id))}>
              지우기
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

/** 다른 기기에서 시작했거나 앱을 다시 연 뒤의 업로드 중 행: 진행률 없이 칩과 "올리기 취소" */
export function ServerUploadRow({ video, performanceId }: { video: PracticeVideoItem; performanceId: number }) {
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  async function cancel() {
    setBusy(true);
    try {
      await deleteVideo(video.id);
    } catch (error) {
      // 이미 지워졌으면(404) 지운 것으로 본다
      if (!(error instanceof Error && 'status' in error && (error as { status: number }).status === 404)) {
        showToast(errorMessage(error));
      }
    } finally {
      setBusy(false);
      setConfirming(false);
      void queryClient.invalidateQueries({ queryKey: videosKey(performanceId) });
    }
  }

  return (
    <div className={styles.upload}>
      <div className={styles.uploadHead}>
        <span className={styles.uploadTitle}>{video.title}</span>
        <StatusChip>업로드 중</StatusChip>
      </div>
      <div className={styles.uploadActions}>
        <Button variant="text" onClick={() => setConfirming(true)}>
          올리기 취소
        </Button>
      </div>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="올리기를 취소할까요?"
        description="올리던 영상은 사라져요"
        confirmLabel="올리기 취소"
        pending={busy}
        onConfirm={cancel}
      />
    </div>
  );
}
