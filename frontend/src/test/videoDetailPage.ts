import { screen } from '@testing-library/react';
import { FakeMedia } from './fakeMedia';
import { openApp, refreshOk } from './openApp';
import { performanceServer } from './performanceApi';
import { server } from './server';
import { videoServer } from './videoApi';

/** 영상 상세를 열고 플레이어가 나타날 때까지 기다린다. 31번은 김서연이 올림(남의 영상), 29번은 내가 올림 */
export async function openVideoDetail(options: Parameters<typeof videoServer>[0] = {}, id = 31) {
  server.use(refreshOk);
  performanceServer();
  const api = videoServer(options);
  const app = openApp(`/teams/7/videos/${id}`);
  await screen.findByRole('slider', { name: '재생 위치' });
  return { ...app, api, video: FakeMedia.element() };
}

/** 영상 길이를 알려 준다(시점 표시는 길이를 알아야 그려진다) */
export function loadVideo(video: HTMLVideoElement, duration = 125) {
  FakeMedia.loadMetadata(video, duration);
}
