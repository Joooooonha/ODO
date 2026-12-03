import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams, useRouter } from '@tanstack/react-router';
import { useState } from 'react';
import { z } from 'zod';
import { ApiError } from '../api/http';
import { useSession } from '../auth/session';
import { ActionError } from '../ui/ActionError';
import { BottomAction } from '../ui/BottomAction';
import { Button } from '../ui/Button';
import { ButtonLink } from '../ui/ButtonLink';
import { EmptyState } from '../ui/EmptyState';
import { FileField } from '../ui/form/FileField';
import { Form, useOdoForm } from '../ui/form/Form';
import { LeaveGuard } from '../ui/form/LeaveGuard';
import { SelectField } from '../ui/form/SelectField';
import { TextArea } from '../ui/form/TextArea';
import { TextField } from '../ui/form/TextField';
import { LoadFailed } from '../ui/LoadFailed';
import { ScreenHeader } from '../ui/ScreenHeader';
import { songsQuery, type Song } from './performanceApi';
import { useSongIntent } from './songIntent';
import { startUpload, useRetryDraft } from './uploadStore';
import {
  VIDEO_EXTENSIONS,
  VIDEO_MAX_BYTES,
  VIDEO_MIME_TYPES,
  VIDEO_SIZE_ERROR,
  VIDEO_TEXT_ERROR,
  VIDEO_TYPE_ERROR,
  videoFormSchema,
} from './videoInput';
import styles from './video.module.css';
import formStyles from './performance.module.css';

/** 영상 올리기(디렉터). 08_PracticeVideo_spec.md 화면 섹션의 "영상 올리기", "상태별 화면" */
export function VideoUploadScreen() {
  const signedIn = useSession((state) => state.status === 'authenticated');
  const { teamId, performanceId } = useParams({ strict: false });
  return (
    <section data-testid="screen-video-upload">
      <ScreenHeader title="영상 올리기" fallback={`/teams/${teamId}/performances/${performanceId}/videos`} />
      {signedIn && <UploadContent teamId={Number(teamId)} performanceId={Number(performanceId)} />}
    </section>
  );
}

function UploadContent({ teamId, performanceId }: { teamId: number; performanceId: number }) {
  const songs = useQuery(songsQuery(performanceId));
  if (songs.isError) return <LoadFailed error={songs.error} onRetry={() => songs.refetch()} />;
  if (!songs.data) return null;
  const mine = songs.data.filter((song) => song.mine);
  if (mine.length === 0) {
    return (
      <>
        <EmptyState title="먼저 곡을 만들어 보세요" />
        <div className={styles.hint}>
          <ButtonLink
            variant="secondary"
            href={`/teams/${teamId}/performances/${performanceId}/songs`}
            onClick={() => useSongIntent.setState({ create: true })}
          >
            곡 만들기
          </ButtonLink>
        </div>
      </>
    );
  }
  return <UploadForm teamId={teamId} performanceId={performanceId} songs={mine} />;
}

function UploadForm({ teamId, performanceId, songs }: { teamId: number; performanceId: number; songs: Song[] }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  // "다시 올리기"로 열렸으면 곡, 제목, 설명을 채운다(파일만 다시 고른다)
  const [draft] = useState(() => useRetryDraft.getState().draft);
  const form = useOdoForm({
    schema: videoFormSchema,
    defaultValues: {
      songId: draft && songs.some((song) => song.id === draft.songId) ? String(draft.songId) : null,
      title: draft?.title ?? '',
      description: draft?.description ?? '',
      file: null,
    },
  });
  const [error, setError] = useState<unknown>(null);
  const [message, setMessage] = useState<string | null>(null);

  // 한 번 쓴 값은 지운다(다음에 올리기 화면을 열 때 다시 채워지지 않게)
  useState(() => {
    useRetryDraft.setState({ draft: null });
  });

  async function submit(values: z.output<typeof videoFormSchema>) {
    setError(null);
    setMessage(null);
    const song = songs.find((item) => String(item.id) === values.songId)!;
    try {
      await startUpload(queryClient, {
        teamId,
        performanceId,
        songId: song.id,
        songName: song.name,
        title: values.title,
        description: values.description,
        file: values.file!,
      });
      await router.navigate({ href: `/teams/${teamId}/performances/${performanceId}/videos`, ignoreBlocker: true });
    } catch (failure) {
      const code = failure instanceof ApiError ? failure.code : null;
      if (code === 'INVALID_SONG') {
        setMessage('고른 곡이 삭제됐어요. 곡을 다시 골라 주세요');
        void queryClient.invalidateQueries({ queryKey: songsQuery(performanceId).queryKey });
      } else if (code === 'NOT_DIRECTOR' || code === 'NOT_SONG_DIRECTOR') {
        setMessage('이 곡에 영상을 올릴 권한이 없어요');
      } else if (code === 'INVALID_PRACTICE_VIDEO_TITLE') {
        form.setError('title', { message: VIDEO_TEXT_ERROR }, { shouldFocus: true });
      } else if (code === 'INVALID_PRACTICE_VIDEO_DESCRIPTION') {
        form.setError('description', { message: VIDEO_TEXT_ERROR }, { shouldFocus: true });
      } else if (code === 'INVALID_PRACTICE_VIDEO_FILE_SIZE') {
        form.setError('file', { message: VIDEO_SIZE_ERROR });
      } else if (code === 'UNSUPPORTED_PRACTICE_VIDEO_TYPE') {
        form.setError('file', { message: VIDEO_TYPE_ERROR });
      } else {
        setError(failure);
      }
    }
  }

  return (
    <div className={formStyles.form}>
      <Form form={form} onSubmit={submit}>
        <LeaveGuard when={form.formState.isDirty} />
        <SelectField
          name="songId"
          label="곡"
          placeholder="곡 고르기"
          options={songs.map((song) => ({ value: String(song.id), label: song.name }))}
        />
        <p className={styles.songHint}>내가 담당하는 곡만 고를 수 있어요</p>
        <TextField name="title" label="제목" maxLength={100} />
        <TextArea name="description" label="설명" maxLength={100} softLimit />
        <FileField
          name="file"
          label="영상"
          chooseLabel="영상 고르기"
          changeLabel="다른 영상 고르기"
          accept={VIDEO_EXTENSIONS}
          mimeTypes={VIDEO_MIME_TYPES}
          maxBytes={VIDEO_MAX_BYTES}
          typeError={VIDEO_TYPE_ERROR}
          sizeError={VIDEO_SIZE_ERROR}
          hint="mp4, mov · 1GB까지"
        />
        <BottomAction screen="white">
          {message !== null && <ActionError message={message} />}
          {error !== null && <ActionError error={error} />}
          <Button variant="primary" type="submit" pending={form.formState.isSubmitting}>
            영상 올리기
          </Button>
        </BottomAction>
      </Form>
    </div>
  );
}
