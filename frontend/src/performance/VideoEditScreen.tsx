import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams, useRouter } from '@tanstack/react-router';
import { useState } from 'react';
import type { z } from 'zod';
import { ApiError } from '../api/http';
import { useSession } from '../auth/session';
import { ActionError } from '../ui/ActionError';
import { BottomAction } from '../ui/BottomAction';
import { Button } from '../ui/Button';
import { Form, useOdoForm } from '../ui/form/Form';
import { LeaveGuard } from '../ui/form/LeaveGuard';
import { TextArea } from '../ui/form/TextArea';
import { TextField } from '../ui/form/TextField';
import { Missing } from '../ui/Missing';
import { ScreenHeader } from '../ui/ScreenHeader';
import { showToast } from '../ui/toast';
import { updateVideo, videoKey, videoQuery, videosKey, type PracticeVideoDetail } from './practiceVideoApi';
import { VideoUnavailable } from './VideoDetailScreen';
import { VIDEO_TEXT_ERROR, videoEditSchema } from './videoInput';
import formStyles from './performance.module.css';

/** 영상 정보 수정(올린 디렉터). 08_PracticeVideo_spec.md 화면 섹션의 "영상 정보 수정", "상태별 화면" */
export function VideoEditScreen() {
  const signedIn = useSession((state) => state.status === 'authenticated');
  const { teamId, videoId } = useParams({ strict: false });
  const detailHref = `/teams/${teamId}/videos/${videoId}`;
  return (
    <section data-testid="screen-video-edit">
      <ScreenHeader title="영상 정보 수정" fallback={detailHref} />
      {signedIn && <EditContent teamId={Number(teamId)} videoId={Number(videoId)} />}
    </section>
  );
}

function EditContent({ teamId, videoId }: { teamId: number; videoId: number }) {
  const query = useQuery(videoQuery(videoId));
  if (query.isError) return <VideoUnavailable teamId={teamId} error={query.error} onRetry={() => query.refetch()} />;
  if (!query.data) return null;
  if (!query.data.mine) {
    return (
      <Missing
        title="올린 사람만 고칠 수 있어요"
        back={{ label: '영상으로', href: `/teams/${teamId}/videos/${videoId}` }}
      />
    );
  }
  return <EditForm teamId={teamId} video={query.data} />;
}

function EditForm({ teamId, video }: { teamId: number; video: PracticeVideoDetail }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const form = useOdoForm({
    schema: videoEditSchema,
    defaultValues: { title: video.title, description: video.description ?? '' },
  });
  const [error, setError] = useState<unknown>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function submit(values: z.output<typeof videoEditSchema>) {
    setError(null);
    setMessage(null);
    try {
      const saved = await updateVideo(video.id, {
        title: values.title,
        description: values.description === '' ? null : values.description,
      });
      queryClient.setQueryData(videoKey(video.id), saved);
      void queryClient.invalidateQueries({ queryKey: videosKey(video.performanceId) });
      await router.navigate({ href: `/teams/${teamId}/videos/${video.id}`, replace: true, ignoreBlocker: true });
      showToast('저장했어요');
    } catch (failure) {
      const code = failure instanceof ApiError ? failure.code : null;
      if (code === 'NOT_PRACTICE_VIDEO_UPLOADER') setMessage('올린 사람만 고칠 수 있어요');
      else if (code === 'INVALID_PRACTICE_VIDEO_TITLE')
        form.setError('title', { message: VIDEO_TEXT_ERROR }, { shouldFocus: true });
      else if (code === 'INVALID_PRACTICE_VIDEO_DESCRIPTION')
        form.setError('description', { message: VIDEO_TEXT_ERROR }, { shouldFocus: true });
      else setError(failure);
    }
  }

  return (
    <div className={formStyles.form}>
      <Form form={form} onSubmit={submit}>
        <LeaveGuard when={form.formState.isDirty} />
        <TextField name="title" label="제목" maxLength={100} />
        <TextArea name="description" label="설명" maxLength={100} softLimit />
        <BottomAction screen="white">
          {message !== null && <ActionError message={message} />}
          {error !== null && <ActionError error={error} />}
          <Button variant="primary" type="submit" pending={form.formState.isSubmitting}>
            저장
          </Button>
        </BottomAction>
      </Form>
    </div>
  );
}
