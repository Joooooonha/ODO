import { QueryClient } from '@tanstack/react-query';
import { HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/http';
import { FakeXhr } from '../test/fakeXhr';
import { conflict, unavailable, videoServer } from '../test/videoApi';
import {
  COMPLETE_RETRY_INTERVAL_MS,
  COMPLETE_RETRY_MAX,
  dismissUpload,
  resetUploads,
  retryComplete,
  retrySend,
  startUpload,
  useUploads,
} from './uploadStore';

// 08_PracticeVideo_spec.md 화면 섹션 "영상 올리기"(업로드, 완료 호출의 재시도)와 "영상 목록"의 실패 세 가지.
// 업로드는 화면이 아니라 앱 전체가 들고 있다. DESIGN.md 9번 "화면을 떠날 때"(beforeunload)

const input = (patch = {}) => ({
  teamId: 7,
  performanceId: 3,
  songId: 12,
  songName: 'Hype Boy (Remix)',
  title: 'Hype Boy 후렴',
  description: '0:40부터 대형 이동',
  file: new File(['x'], 'a.mp4', { type: 'video/mp4' }),
  ...patch,
});

const only = () => {
  const entries = useUploads.getState().uploads;
  expect(entries).toHaveLength(1);
  return entries[0]!;
};

/** 진행 중인 setTimeout만 가짜로 둔다(MSW의 응답은 그대로 흐른다) */
const settle = async () => {
  for (let i = 0; i < 20; i++) await new Promise((resolve) => setImmediate(resolve));
};
const tick = async (ms: number) => {
  await vi.advanceTimersByTimeAsync(ms);
  await settle();
};
const tickRetries = async (count: number) => {
  for (let i = 0; i < count; i++) await tick(2000);
};

beforeEach(() => {
  FakeXhr.install();
  resetUploads();
});

afterEach(() => {
  vi.useRealTimers();
  resetUploads();
});

describe('업로드 시작', () => {
  it('업로드 시작 API를 부르고, 받은 주소로 파일을 PUT한다(곡, 제목, 설명, 크기, 형식을 보낸다)', async () => {
    const api = videoServer();
    const file = new File(['abcd'], 'a.mp4', { type: 'video/mp4' });
    await startUpload(new QueryClient(), input({ file }));
    expect(api.bodies).toEqual([
      { songId: 12, title: 'Hype Boy 후렴', description: '0:40부터 대형 이동', fileSize: 4, contentType: 'video/mp4' },
    ]);
    const xhr = FakeXhr.last;
    expect(xhr.method).toBe('PUT');
    expect(xhr.url).toBe('https://r2.example/upload/50');
    expect(xhr.headers['Content-Type']).toBe('video/mp4');
    expect(xhr.body).toBe(file);
    expect(only()).toMatchObject({ phase: 'sending', percent: 0, videoId: 50, performanceId: 3 });
  });

  it('설명이 비어 있으면 null로 보낸다', async () => {
    const api = videoServer();
    await startUpload(new QueryClient(), input({ description: '' }));
    expect(api.bodies[0]).toMatchObject({ description: null });
  });

  it('시작이 거절되면 오류를 던지고, 업로드 목록에는 남기지 않는다', async () => {
    videoServer({ startResponse: () => HttpResponse.json({ code: 'INVALID_SONG' }, { status: 400 }) });
    await expect(startUpload(new QueryClient(), input())).rejects.toMatchObject({ code: 'INVALID_SONG' });
    await expect(startUpload(new QueryClient(), input())).rejects.toBeInstanceOf(ApiError);
    expect(useUploads.getState().uploads).toEqual([]);
    expect(FakeXhr.instances).toHaveLength(0);
  });

  it('R2로 보내는 동안 진행률(%)이 바뀐다', async () => {
    videoServer();
    await startUpload(new QueryClient(), input());
    FakeXhr.last.progress(250, 1000);
    expect(only().percent).toBe(25);
    FakeXhr.last.progress(999, 1000);
    expect(only().percent).toBe(99);
  });
});

describe('보내기가 끝난 뒤(완료 호출)', () => {
  it('완료를 부르고, 성공하면 업로드 목록에서 빼며 영상 목록을 다시 불러오게 한다', async () => {
    const api = videoServer();
    const queryClient = new QueryClient();
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    await startUpload(queryClient, input());
    FakeXhr.last.finish();
    await vi.waitFor(() => expect(useUploads.getState().uploads).toEqual([]));
    expect(api.calls).toContain('POST /api/practice-videos/50/upload-completion');
    await vi.waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ['performances', 3, 'videos'] }));
  });

  it('보내기가 끝나고 완료를 기다리는 동안은 "마무리 중"이다', async () => {
    videoServer({ completeResponses: [() => conflict('UPLOADED_FILE_NOT_FOUND')()] });
    await startUpload(new QueryClient(), input());
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    FakeXhr.last.finish();
    await tick(0);
    expect(only().phase).toBe('finishing');
  });
});

describe('완료 호출의 재시도(2초 간격으로 최대 5번 더, 처음까지 모두 6번)', () => {
  it('상수가 spec의 숫자와 같다', () => {
    expect(COMPLETE_RETRY_INTERVAL_MS).toBe(2000);
    expect(COMPLETE_RETRY_MAX).toBe(5);
  });

  it('UPLOADED_FILE_NOT_FOUND이면 2초 뒤 다시 부르고, 성공하면 끝낸다', async () => {
    const notFound = () => conflict('UPLOADED_FILE_NOT_FOUND')();
    const api = videoServer({ completeResponses: [notFound, notFound] });
    await startUpload(new QueryClient(), input());
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    FakeXhr.last.finish();
    await tick(0);
    expect(api.completeCalls).toBe(1);
    await tick(1999);
    expect(api.completeCalls).toBe(1);
    await tick(1);
    expect(api.completeCalls).toBe(2);
    await tick(2000);
    expect(api.completeCalls).toBe(3);
    await tick(0);
    expect(useUploads.getState().uploads).toEqual([]);
  });

  it('STORAGE_UNAVAILABLE도 같은 규칙으로 다시 부른다', async () => {
    const api = videoServer({ completeResponses: [unavailable] });
    await startUpload(new QueryClient(), input());
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    FakeXhr.last.finish();
    await tick(0);
    await tick(2000);
    expect(api.completeCalls).toBe(2);
    await tick(0);
    expect(useUploads.getState().uploads).toEqual([]);
  });

  it('6번(처음 + 5번)을 모두 쓰고도 실패하면 멈추고 "완료 확인 실패"로 바꾼다. 더 부르지 않는다', async () => {
    const notFound = () => conflict('UPLOADED_FILE_NOT_FOUND')();
    const api = videoServer({ completeResponses: Array(10).fill(notFound) });
    await startUpload(new QueryClient(), input());
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    FakeXhr.last.finish();
    await tick(0);
    await tickRetries(5);
    expect(api.completeCalls).toBe(6);
    expect(only()).toMatchObject({ phase: 'failed', failure: 'complete' });
    await tick(60_000);
    expect(api.completeCalls).toBe(6);
    expect(FakeXhr.instances).toHaveLength(1);
  });
});

describe('실패 세 가지', () => {
  it('① R2로 보내기(PUT)가 실패하면 "보내기 실패"가 되고, 완료를 부르지 않는다', async () => {
    const api = videoServer();
    await startUpload(new QueryClient(), input());
    FakeXhr.last.fail();
    expect(only()).toMatchObject({ phase: 'failed', failure: 'send' });
    expect(api.completeCalls).toBe(0);
  });

  it('① R2가 오류 상태(403 등)로 응답해도 보내기 실패다', async () => {
    const api = videoServer();
    await startUpload(new QueryClient(), input());
    FakeXhr.last.finish(403);
    expect(only()).toMatchObject({ phase: 'failed', failure: 'send' });
    expect(api.completeCalls).toBe(0);
  });

  it('① 다시 올리기: 같은 파일로 새 업로드를 시작하고(시작 API를 새로 부름), 실패한 행은 삭제 API로 지운다', async () => {
    const api = videoServer();
    const file = new File(['abcd'], 'a.mp4', { type: 'video/mp4' });
    await startUpload(new QueryClient(), input({ file }));
    FakeXhr.last.fail();
    const failedId = only().id;
    await retrySend(new QueryClient(), failedId);
    expect(api.calls).toEqual([
      'POST /api/performances/3/practice-videos',
      'DELETE /api/practice-videos/50',
      'POST /api/performances/3/practice-videos',
    ]);
    expect(FakeXhr.instances).toHaveLength(2);
    expect(FakeXhr.last.url).toBe('https://r2.example/upload/51');
    expect(FakeXhr.last.body).toBe(file);
    expect(only()).toMatchObject({ phase: 'sending', failure: null, videoId: 51, percent: 0 });
  });

  it('② PUT은 끝났는데 완료 호출만 실패하면 파일을 다시 보내지 않는다: "다시 시도"는 완료 호출만 부른다', async () => {
    const notFound = () => conflict('UPLOADED_FILE_NOT_FOUND')();
    const api = videoServer({ completeResponses: Array(6).fill(notFound) });
    await startUpload(new QueryClient(), input());
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    FakeXhr.last.finish();
    await tick(0);
    await tickRetries(5);
    expect(only()).toMatchObject({ phase: 'failed', failure: 'complete' });
    const startCallsBefore = api.calls.filter((call) => call.startsWith('POST /api/performances')).length;

    await retryComplete(new QueryClient(), only().id);
    await tick(0);
    expect(FakeXhr.instances).toHaveLength(1);
    expect(api.calls.filter((call) => call.startsWith('POST /api/performances'))).toHaveLength(startCallsBefore);
    expect(api.calls.some((call) => call.startsWith('DELETE'))).toBe(false);
    expect(api.completeCalls).toBe(7);
    expect(useUploads.getState().uploads).toEqual([]);
  });

  it('② "다시 시도"도 같은 재시도 규칙을 쓰고, 또 실패하면 같은 상태로 돌아온다', async () => {
    const notFound = () => conflict('UPLOADED_FILE_NOT_FOUND')();
    const api = videoServer({ completeResponses: Array(20).fill(notFound) });
    await startUpload(new QueryClient(), input());
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    FakeXhr.last.finish();
    await tick(0);
    await tickRetries(5);
    void retryComplete(new QueryClient(), only().id);
    await tick(0);
    await tickRetries(5);
    expect(api.completeCalls).toBe(12);
    expect(only()).toMatchObject({ phase: 'failed', failure: 'complete' });
  });

  it('③ 완료 기한이 지나면(UPLOAD_DEADLINE_PASSED) 다시 시도하지 않고 "기한 지남"이다', async () => {
    const api = videoServer({ completeResponses: [conflict('UPLOAD_DEADLINE_PASSED')] });
    await startUpload(new QueryClient(), input());
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    FakeXhr.last.finish();
    await tick(0);
    await tick(60_000);
    expect(api.completeCalls).toBe(1);
    expect(only()).toMatchObject({ phase: 'failed', failure: 'expired' });
  });

  it('③ 기한이 지난 업로드의 "다시 올리기"는 처음부터 새로 올린다(남은 행은 삭제 API로 지운다)', async () => {
    const api = videoServer({ completeResponses: [conflict('UPLOAD_DEADLINE_PASSED')] });
    await startUpload(new QueryClient(), input());
    FakeXhr.last.finish();
    await vi.waitFor(() => expect(only().failure).toBe('expired'));
    await retrySend(new QueryClient(), only().id);
    expect(api.calls).toContain('DELETE /api/practice-videos/50');
    expect(FakeXhr.instances).toHaveLength(2);
    expect(only()).toMatchObject({ phase: 'sending', videoId: 51 });
  });

  it('올린 파일이 달라(UPLOADED_FILE_MISMATCH) 서버가 행을 이미 지웠으면 다시 올릴 때 삭제 API를 부르지 않는다', async () => {
    const api = videoServer({ completeResponses: [conflict('UPLOADED_FILE_MISMATCH')] });
    await startUpload(new QueryClient(), input());
    FakeXhr.last.finish();
    await vi.waitFor(() => expect(only().failure).toBe('mismatch'));
    expect(api.completeCalls).toBe(1);
    await retrySend(new QueryClient(), only().id);
    expect(api.calls.some((call) => call.startsWith('DELETE'))).toBe(false);
    expect(FakeXhr.instances).toHaveLength(2);
  });

  it('디렉터 지정이 해제됐으면(NOT_DIRECTOR) 다시 시도하지 않고 "권한 없음"이다', async () => {
    const api = videoServer({
      completeResponses: [() => HttpResponse.json({ code: 'NOT_DIRECTOR' }, { status: 403 })],
    });
    await startUpload(new QueryClient(), input());
    FakeXhr.last.finish();
    await vi.waitFor(() => expect(only().failure).toBe('not-director'));
    expect(api.completeCalls).toBe(1);
  });
});

describe('지우기(올리기 취소, 실패한 행 정리)', () => {
  it('삭제 API를 부르고 업로드 목록에서 뺀다', async () => {
    const api = videoServer();
    await startUpload(new QueryClient(), input());
    FakeXhr.last.fail();
    await dismissUpload(new QueryClient(), only().id);
    expect(api.calls).toContain('DELETE /api/practice-videos/50');
    expect(useUploads.getState().uploads).toEqual([]);
  });

  it('이미 지워진 행(404)이어도 지운 것으로 본다', async () => {
    videoServer({ deleteResponse: () => HttpResponse.json({ code: 'PRACTICE_VIDEO_NOT_FOUND' }, { status: 404 }) });
    await startUpload(new QueryClient(), input());
    FakeXhr.last.fail();
    await dismissUpload(new QueryClient(), only().id);
    expect(useUploads.getState().uploads).toEqual([]);
  });

  it('보내는 중에 취소하면 R2로 보내던 요청도 멈춘다', async () => {
    videoServer();
    await startUpload(new QueryClient(), input());
    const xhr = FakeXhr.last;
    await dismissUpload(new QueryClient(), only().id);
    expect(xhr.aborted).toBe(true);
  });
});

describe('탭을 닫거나 새로 고칠 때(beforeunload)', () => {
  const unload = () => {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  };

  it('올리는 중(보내는 중, 마무리 중)에는 브라우저 기본 경고를 띄운다', async () => {
    videoServer({ completeResponses: [() => conflict('UPLOADED_FILE_NOT_FOUND')()] });
    expect(unload()).toBe(false);
    await startUpload(new QueryClient(), input());
    expect(unload()).toBe(true);
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    FakeXhr.last.finish();
    await tick(0);
    expect(only().phase).toBe('finishing');
    expect(unload()).toBe(true);
  });

  it('끝났거나 실패했거나 지웠으면 띄우지 않는다', async () => {
    videoServer();
    await startUpload(new QueryClient(), input());
    FakeXhr.last.fail();
    expect(unload()).toBe(false);
    await dismissUpload(new QueryClient(), only().id);
    expect(unload()).toBe(false);

    await startUpload(new QueryClient(), input());
    FakeXhr.last.finish();
    await vi.waitFor(() => expect(useUploads.getState().uploads).toEqual([]));
    expect(unload()).toBe(false);
  });
});
