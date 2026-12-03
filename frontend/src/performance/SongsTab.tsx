import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { errorMessage } from '../api/errorMessage';
import { ApiError } from '../api/http';
import { useSession } from '../auth/session';
import { memberLabel } from '../team/teamApi';
import { BottomAction } from '../ui/BottomAction';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { EmptyState } from '../ui/EmptyState';
import { ListRow } from '../ui/ListRow';
import { LoadFailed } from '../ui/LoadFailed';
import { MoreMenu } from '../ui/MoreMenu';
import { Section } from '../ui/Section';
import { Skeleton, SkeletonBlock } from '../ui/Skeleton';
import { showToast } from '../ui/toast';
import { useDelayedVisible } from '../ui/useDelayedVisible';
import { deleteSong, performanceQuery, rosterQuery, songsQuery, type Song } from './performanceApi';
import { SongSheet } from './SongSheet';
import { useSongIntent } from './songIntent';
import styles from './performance.module.css';

/** 곡 탭. 06_Performance_spec.md 화면 섹션의 "곡 탭", "상태별 화면" */
export function SongsTab() {
  const signedIn = useSession((state) => state.status === 'authenticated');
  return (
    <section data-testid="screen-performance-songs" className={styles.tabBody}>
      {signedIn && <SongsContent />}
    </section>
  );
}

function SongsContent() {
  const performanceId = Number(useParams({ strict: false }).performanceId);
  const queryClient = useQueryClient();
  const songs = useQuery(songsQuery(performanceId));
  const performance = useQuery(performanceQuery(performanceId));
  // 곡 API에는 담당 디렉터의 이름만 있어, 기수는 공연 명단에서 찾는다(못 찾으면 이름만 쓴다)
  const roster = useQuery(rosterQuery(performanceId));
  const showSkeleton = useDelayedVisible(songs.isPending);
  const isDirector = performance.data?.myRole === 'DIRECTOR';

  // 닫히는 동안 제목이 바뀌지 않도록, 열림과 고르던 곡을 따로 둔다(곡은 다 닫힌 뒤에 비운다)
  const [sheetOpen, setSheetOpen] = useState(() => useSongIntent.getState().create);
  // 영상 올리기에서 "곡 만들기"로 왔으면 만들기 시트를 바로 열어 둔다(표시는 한 번 읽고 지운다)
  useEffect(() => {
    useSongIntent.setState({ create: false });
  }, []);
  const [sheetSong, setSheetSong] = useState<Song | null>(null);
  const openSheet = (song: Song | null) => {
    setSheetSong(song);
    setSheetOpen(true);
  };
  const [deleting, setDeleting] = useState<Song | null>(null);

  const remove = useMutation({
    mutationFn: (song: Song) => deleteSong(song.id),
    onSuccess: () => showToast('곡을 삭제했어요'),
    onError: (error) => {
      const code = error instanceof ApiError ? error.code : null;
      if (code === 'SONG_NOT_FOUND') showToast('이미 없는 곡이에요');
      else if (code === 'NOT_SONG_DIRECTOR') {
        showToast('이 일을 할 권한이 없어요');
        // 내 역할이 바뀌었을 수 있어 공연 상세도 다시 불러온다
        void queryClient.invalidateQueries({ queryKey: performanceQuery(performanceId).queryKey });
      } else showToast(errorMessage(error));
    },
    onSettled: () => {
      setDeleting(null);
      void queryClient.invalidateQueries({ queryKey: songsQuery(performanceId).queryKey });
    },
  });

  if (songs.isError) return <LoadFailed error={songs.error} onRetry={() => songs.refetch()} />;
  if (!songs.data) {
    return (
      showSkeleton && (
        <Skeleton>
          {[0, 1, 2].map((index) => (
            <Section key={index} label="불러오는 중">
              <SkeletonBlock height={44} />
            </Section>
          ))}
        </Skeleton>
      )
    );
  }

  const createAction = isDirector && (
    <BottomAction screen="gray">
      <Button variant="primary" onClick={() => openSheet(null)}>
        곡 만들기
      </Button>
    </BottomAction>
  );

  return (
    <>
      {createAction}
      {songs.data.length === 0 ? (
        <EmptyState
          title={isDirector ? '첫 곡을 만들어 보세요' : '디렉터가 곡을 만들면 여기에 보여요'}
          description={isDirector ? '연습 영상은 곡을 고른 뒤 올릴 수 있어요' : undefined}
        />
      ) : (
        songs.data.map((song) => {
          const generation =
            roster.data?.find((member) => member.accountId === song.directorAccountId)?.generation ?? null;
          return (
            <Section key={song.id} label={song.name}>
              <ListRow
                title={song.name}
                description={`담당 ${memberLabel({ name: song.directorName, generation })}`}
                trailing={
                  song.mine ? (
                    <MoreMenu
                      label="곡 더 보기"
                      items={[
                        { label: '이름 수정', onSelect: () => openSheet(song) },
                        { label: '삭제', onSelect: () => setDeleting(song), danger: true },
                      ]}
                    />
                  ) : undefined
                }
              />
            </Section>
          );
        })
      )}
      <SongSheet
        performanceId={performanceId}
        song={sheetSong}
        open={sheetOpen}
        onOpenChange={(open) => !open && setSheetOpen(false)}
        onOpenChangeComplete={(open) => !open && setSheetSong(null)}
      />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="이 곡을 삭제할까요?"
        description="이 곡의 연습 영상은 남아요"
        confirmLabel="삭제"
        pending={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting)}
      />
    </>
  );
}
