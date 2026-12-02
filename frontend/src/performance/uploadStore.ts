import type { QueryClient } from '@tanstack/react-query';
import { create } from 'zustand';
import { ApiError } from '../api/http';
import { showToast } from '../ui/toast';
import { completeVideoUpload, deleteVideo, startVideoUpload, videosKey, type UploadTarget } from './practiceVideoApi';
import { videoContentType } from './videoInput';

// 연습 영상 업로드. 화면이 아니라 앱 전체가 들고 있어, 다른 화면으로 가도 계속된다.
// 08_PracticeVideo_spec.md 화면 섹션 "영상 올리기"(완료 호출의 재시도), "영상 목록"(실패 세 가지)

/** 완료 호출을 다시 부르는 간격과 횟수(처음 호출에 더해 최대 5번 더, 모두 6번) */
export const COMPLETE_RETRY_INTERVAL_MS = 2000;
export const COMPLETE_RETRY_MAX = 5;

export type UploadFailure = 'send' | 'complete' | 'expired' | 'mismatch' | 'not-director';

export interface UploadEntry {
  id: string;
  teamId: number;
  performanceId: number;
  songId: number;
  songName: string;
  title: string;
  description: string;
  /** 이 기기에 남은 파일. 앱을 다시 열면 없다 */
  file: File | null;
  videoId: number | null;
  phase: 'sending' | 'finishing' | 'failed';
  percent: number;
  failure: UploadFailure | null;
}

export interface UploadInput {
  teamId: number;
  performanceId: number;
  songId: number;
  songName: string;
  title: string;
  description: string;
  file: File;
}

export const useUploads = create<{ uploads: UploadEntry[] }>(() => ({ uploads: [] }));

/** 올리기 화면이 "다시 올리기"로 열릴 때 채울 값. 화면이 한 번 읽고 지운다 */
export const useRetryDraft = create<{ draft: { songId: number; title: string; description: string } | null }>(() => ({
  draft: null,
}));

const requests = new Map<string, XMLHttpRequest>();
let sequence = 0;

const find = (id: string) => useUploads.getState().uploads.find((entry) => entry.id === id);

function patch(id: string, change: Partial<UploadEntry>) {
  useUploads.setState((state) => ({
    uploads: state.uploads.map((entry) => (entry.id === id ? { ...entry, ...change } : entry)),
  }));
}

function remove(id: string) {
  requests.delete(id);
  useUploads.setState((state) => ({ uploads: state.uploads.filter((entry) => entry.id !== id) }));
}

export function resetUploads() {
  for (const xhr of requests.values()) xhr.abort();
  requests.clear();
  useUploads.setState({ uploads: [] });
}

const codeOf = (error: unknown) => (error instanceof ApiError ? error.code : null);
const isNotFound = (error: unknown) => error instanceof ApiError && error.status === 404;

function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

function bodyOf(entry: Pick<UploadEntry, 'songId' | 'title' | 'description'>, file: File) {
  return {
    songId: entry.songId,
    title: entry.title,
    description: entry.description === '' ? null : entry.description,
    fileSize: file.size,
    contentType: videoContentType(file) ?? file.type,
  };
}

/** 업로드를 시작한다. 시작 API가 거절하면 오류를 던지고 아무것도 남기지 않는다. 파일 보내기는 뒤에서 계속된다 */
export async function startUpload(queryClient: QueryClient, input: UploadInput): Promise<string> {
  const started = await startVideoUpload(input.performanceId, bodyOf(input, input.file));
  const id = `upload-${++sequence}`;
  useUploads.setState((state) => ({
    uploads: [
      ...state.uploads,
      {
        id,
        teamId: input.teamId,
        performanceId: input.performanceId,
        songId: input.songId,
        songName: input.songName,
        title: input.title,
        description: input.description,
        file: input.file,
        videoId: started.video.id,
        phase: 'sending',
        percent: 0,
        failure: null,
      },
    ],
  }));
  void invalidateVideos(queryClient, input.performanceId);
  sendFile(queryClient, id, input.file, started.upload);
  return id;
}

function invalidateVideos(queryClient: QueryClient, performanceId: number) {
  return queryClient.invalidateQueries({ queryKey: videosKey(performanceId) });
}

/** R2로 한 번의 PUT. 진행률을 알 수 있게 XMLHttpRequest로 보낸다 */
function sendFile(queryClient: QueryClient, id: string, file: File, target: UploadTarget) {
  const xhr = new XMLHttpRequest();
  requests.set(id, xhr);
  xhr.open(target.method, target.url);
  for (const [name, value] of Object.entries(target.headers)) xhr.setRequestHeader(name, value);
  xhr.upload.addEventListener('progress', (event) => {
    if (!event.lengthComputable || event.total === 0) return;
    patch(id, { percent: Math.min(99, Math.floor((event.loaded / event.total) * 100)) });
  });
  const fail = () => {
    if (!requests.has(id)) return;
    requests.delete(id);
    patch(id, { phase: 'failed', failure: 'send' });
  };
  xhr.addEventListener('load', () => {
    if (!requests.has(id)) return;
    if (xhr.status < 200 || xhr.status >= 300) return fail();
    requests.delete(id);
    void finish(queryClient, id);
  });
  xhr.addEventListener('error', fail);
  xhr.addEventListener('abort', fail);
  xhr.send(file);
}

/** 완료 호출. 아직 객체가 안 보이거나 저장소가 막히거나 연결이 끊기면 2초 간격으로 다시 부른다 */
async function finish(queryClient: QueryClient, id: string) {
  const entry = find(id);
  if (!entry || entry.videoId === null) return;
  patch(id, { phase: 'finishing', percent: 100, failure: null });
  for (let attempt = 0; ; attempt++) {
    try {
      await completeVideoUpload(entry.videoId);
      if (!find(id)) return;
      remove(id);
      await invalidateVideos(queryClient, entry.performanceId);
      showToast('영상을 올렸어요');
      return;
    } catch (error) {
      if (!find(id)) return;
      const code = codeOf(error);
      const retriable =
        code === 'UPLOADED_FILE_NOT_FOUND' ||
        code === 'STORAGE_UNAVAILABLE' ||
        (error instanceof ApiError && error.kind === 'network');
      if (retriable && attempt < COMPLETE_RETRY_MAX) {
        await sleep(COMPLETE_RETRY_INTERVAL_MS);
        if (!find(id)) return;
        continue;
      }
      let failure: UploadFailure = 'complete';
      if (code === 'UPLOAD_DEADLINE_PASSED' || isNotFound(error)) failure = 'expired';
      else if (code === 'UPLOADED_FILE_MISMATCH') failure = 'mismatch';
      else if (code === 'NOT_DIRECTOR') failure = 'not-director';
      patch(id, { phase: 'failed', failure });
      return;
    }
  }
}

/** "다시 시도": 파일을 다시 보내지 않고 완료 호출만 다시 한다 */
export async function retryComplete(queryClient: QueryClient, id: string) {
  await finish(queryClient, id);
}

/** "다시 올리기": 남은 행을 지우고 같은 파일로 새 업로드를 시작한다(파일이 없으면 화면이 올리기 화면을 연다) */
export async function retrySend(queryClient: QueryClient, id: string) {
  const entry = find(id);
  if (!entry?.file) return;
  const file = entry.file;
  // 올린 파일이 달라서 실패했으면 서버가 행을 이미 지웠다
  if (entry.videoId !== null && entry.failure !== 'mismatch') {
    try {
      await deleteVideo(entry.videoId);
    } catch {
      // 지우지 못해도 새로 올린다. 남은 행은 완료 기한 뒤 서버가 청소한다
    }
  }
  patch(id, { phase: 'sending', percent: 0, failure: null, videoId: null });
  try {
    const started = await startVideoUpload(entry.performanceId, bodyOf(entry, file));
    if (!find(id)) return;
    patch(id, { videoId: started.video.id });
    void invalidateVideos(queryClient, entry.performanceId);
    sendFile(queryClient, id, file, started.upload);
  } catch {
    patch(id, { phase: 'failed', failure: 'send' });
  }
}

/** 지우기와 올리기 취소: 보내던 요청을 멈추고 삭제 API로 행을 지운다. 이미 없으면(404) 지운 것으로 본다 */
export async function dismissUpload(queryClient: QueryClient, id: string) {
  const entry = find(id);
  if (!entry) return;
  const xhr = requests.get(id);
  requests.delete(id);
  xhr?.abort();
  if (entry.videoId !== null) {
    try {
      await deleteVideo(entry.videoId);
    } catch (error) {
      if (!isNotFound(error)) {
        patch(id, { phase: 'failed', failure: entry.failure ?? 'send' });
        throw error;
      }
    }
  }
  remove(id);
  void invalidateVideos(queryClient, entry.performanceId);
}

// 올리는 중(보내는 중과 마무리 중)에 탭을 닫거나 새로 고치려 하면 브라우저의 기본 경고를 띄운다. DESIGN.md 9번 "화면을 떠날 때"
function warnBeforeUnload(event: BeforeUnloadEvent) {
  event.preventDefault();
  event.returnValue = '';
}

let warning = false;
useUploads.subscribe((state) => {
  const uploading = state.uploads.some((entry) => entry.phase !== 'failed');
  if (uploading && !warning) window.addEventListener('beforeunload', warnBeforeUnload);
  else if (!uploading && warning) window.removeEventListener('beforeunload', warnBeforeUnload);
  warning = uploading;
});
