import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { z } from 'zod';
import { ApiError } from '../api/http';
import { ActionError } from '../ui/ActionError';
import { Button } from '../ui/Button';
import { Form, useOdoForm } from '../ui/form/Form';
import { TextField } from '../ui/form/TextField';
import { Sheet } from '../ui/Sheet';
import { showToast } from '../ui/toast';
import { createSong, performanceQuery, songsQuery, updateSong, type Song } from './performanceApi';
import { SONG_NAME_ERROR, songFormSchema } from './songInput';
import styles from './performance.module.css';

interface SongSheetProps {
  performanceId: number;
  /** 곡을 만들 때는 null, 이름을 고칠 때는 그 곡 */
  song: Song | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 열리거나 닫히는 움직임이 다 끝났을 때 */
  onOpenChangeComplete?: (open: boolean) => void;
}

/** 곡 만들기와 곡 이름 수정 시트. 06_Performance_spec.md "곡 탭" */
export function SongSheet({ performanceId, song, open, onOpenChange, onOpenChangeComplete }: SongSheetProps) {
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      onOpenChangeComplete={onOpenChangeComplete}
      title={song ? '이름 수정' : '곡 만들기'}
    >
      <SongForm performanceId={performanceId} song={song} onDone={() => onOpenChange(false)} />
    </Sheet>
  );
}

/** 시트를 열 때마다 새로 만들어져, 이름을 고칠 때는 지금 이름이 채워진다 */
function SongForm({ performanceId, song, onDone }: { performanceId: number; song: Song | null; onDone: () => void }) {
  const queryClient = useQueryClient();
  const form = useOdoForm({ schema: songFormSchema, defaultValues: { name: song?.name ?? '' } });
  const [error, setError] = useState<unknown>(null);

  async function submit(values: z.output<typeof songFormSchema>) {
    setError(null);
    try {
      if (song) {
        await updateSong(song.id, values.name);
        showToast('곡 이름을 바꿨어요');
      } else {
        await createSong(performanceId, values.name);
        showToast('곡을 만들었어요');
      }
      await queryClient.invalidateQueries({ queryKey: songsQuery(performanceId).queryKey });
      onDone();
    } catch (failure) {
      const code = failure instanceof ApiError ? failure.code : null;
      if (code === 'INVALID_SONG_NAME') {
        form.setError('name', { message: SONG_NAME_ERROR }, { shouldFocus: true });
      } else if (code === 'NOT_DIRECTOR' || code === 'NOT_SONG_DIRECTOR') {
        // 권한이 없으니 시트를 닫고, 내 역할과 곡 목록을 다시 불러온다
        showToast('이 일을 할 권한이 없어요');
        void queryClient.invalidateQueries({ queryKey: performanceQuery(performanceId).queryKey });
        void queryClient.invalidateQueries({ queryKey: songsQuery(performanceId).queryKey });
        onDone();
      } else if (code === 'SONG_NOT_FOUND') {
        showToast('이미 없는 곡이에요');
        void queryClient.invalidateQueries({ queryKey: songsQuery(performanceId).queryKey });
        onDone();
      } else {
        setError(failure);
      }
    }
  }

  return (
    <Form form={form} onSubmit={submit}>
      <TextField name="name" label="곡 이름" placeholder="Hype Boy (Remix)" maxLength={100} />
      <div className={styles.sheetActions}>
        {error !== null && <ActionError error={error} />}
        <Button variant="primary" type="submit" block pending={form.formState.isSubmitting}>
          {song ? '저장' : '곡 만들기'}
        </Button>
      </div>
    </Form>
  );
}
