import { act, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { expireSession, logout } from '../auth/session';
import { FakeXhr } from '../test/fakeXhr';
import { openApp, refreshOk } from '../test/openApp';
import { performanceServer } from '../test/performanceApi';
import { server } from '../test/server';
import { videoServer } from '../test/videoApi';
import { resetUploads, startUpload, useUploads } from './uploadStore';

// 12_Account_spec.md "로그아웃하면 화면이 들고 있던 서버 데이터를 모두 비운다". 올리는 중인 업로드도 그 기기의 다른 사람에게 남지 않아야 한다

beforeEach(() => {
  FakeXhr.install();
  resetUploads();
});

afterEach(() => resetUploads());

async function openUploading() {
  server.use(
    refreshOk,
    http.post('/api/auth/logout', () => new HttpResponse(null, { status: 204 })),
  );
  performanceServer();
  videoServer();
  const app = openApp('/teams/7/performances/3/videos');
  await screen.findByRole('heading', { level: 1, name: '2026 정기공연' });
  await act(async () => {
    await startUpload(app.queryClient, {
      teamId: 7,
      performanceId: 3,
      songId: 12,
      songName: 'Hype Boy (Remix)',
      title: 'Hype Boy 후렴',
      description: '',
      file: new File(['x'], 'a.mp4', { type: 'video/mp4' }),
    });
  });
  expect(useUploads.getState().uploads).toHaveLength(1);
  return app;
}

const unload = () => {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
};

describe('로그아웃과 로그인 만료', () => {
  it('로그아웃하면 올리던 업로드를 멈추고 목록을 비우며, 탭 닫기 경고도 사라진다', async () => {
    await openUploading();
    const xhr = FakeXhr.last;
    expect(unload()).toBe(true);
    await act(() => logout());
    await waitFor(() => expect(useUploads.getState().uploads).toEqual([]));
    expect(xhr.aborted).toBe(true);
    expect(unload()).toBe(false);
  });

  it('로그인이 만료돼도 같다', async () => {
    await openUploading();
    const xhr = FakeXhr.last;
    await act(async () => expireSession());
    await waitFor(() => expect(useUploads.getState().uploads).toEqual([]));
    expect(xhr.aborted).toBe(true);
    expect(unload()).toBe(false);
  });
});
