import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FakeMedia } from '../test/fakeMedia';
import { openApp, refreshOk } from '../test/openApp';
import { performanceServer } from '../test/performanceApi';
import { server } from '../test/server';
import { videoServer } from '../test/videoApi';

// 15_MobileApp_spec.md "화면별 구성"의 영상 전체 화면. 웹도 같은 화면을 쓴다
// 31번 영상은 김서연이 올림, 29번은 내가 올림(더 보기가 있다)

beforeEach(() => FakeMedia.install());
afterEach(() => FakeMedia.restore());

async function openDetail(id = 31) {
  server.use(refreshOk);
  performanceServer();
  videoServer();
  const app = openApp(`/teams/7/videos/${id}`);
  await screen.findByRole('slider', { name: '재생 위치' });
  return { path: () => app.router.state.location.pathname, video: FakeMedia.element() };
}

const button = (name: string) => screen.getByRole('button', { name });
const settle = () => act(async () => {});

describe('전체 화면', () => {
  it('"뒤로"를 누르면 전체 화면만 끝나고 영상 상세에 남는다. 한 번 더 누르면 앞 화면으로 간다', async () => {
    const fullscreen = FakeMedia.fullscreen();
    const { path } = await openDetail();
    fireEvent.click(button('전체 화면'));
    expect(fullscreen.element()).toBe(screen.getByTestId('video-player'));

    fireEvent.click(button('뒤로'));
    await settle();
    expect(fullscreen.element()).toBeNull();
    expect(path()).toBe('/teams/7/videos/31');

    fireEvent.click(button('뒤로'));
    await waitFor(() => expect(path()).toBe('/teams/7/performances/3/videos'));
  });

  it('버튼이 "전체 화면 끝내기"로 바뀌고, 누르면 끝난다', async () => {
    const fullscreen = FakeMedia.fullscreen();
    await openDetail();
    fireEvent.click(button('전체 화면'));
    fireEvent.click(await screen.findByRole('button', { name: '전체 화면 끝내기' }));
    expect(fullscreen.element()).toBeNull();
    expect(await screen.findByRole('button', { name: '전체 화면' })).toBeInTheDocument();
  });

  // 브라우저의 Esc나 휴대폰이 끝낸 경우
  it('버튼을 누르지 않고 끝나도 버튼이 "전체 화면"으로 돌아온다', async () => {
    FakeMedia.fullscreen();
    await openDetail();
    fireEvent.click(button('전체 화면'));
    await screen.findByRole('button', { name: '전체 화면 끝내기' });
    await act(() => document.exitFullscreen());
    expect(button('전체 화면')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '전체 화면 끝내기' })).not.toBeInTheDocument();
  });

  // 메뉴는 전체 화면인 요소 밖에 그려져 눌러도 보이지 않는다
  it('"더 보기"는 전체 화면에서 숨고, 끝나면 다시 보인다', async () => {
    FakeMedia.fullscreen();
    await openDetail(29);
    expect(await screen.findByRole('button', { name: '더 보기' })).toBeInTheDocument();
    fireEvent.click(button('전체 화면'));
    await waitFor(() => expect(screen.queryByRole('button', { name: '더 보기' })).not.toBeInTheDocument());
    await act(() => document.exitFullscreen());
    expect(button('더 보기')).toBeInTheDocument();
  });
});

describe('아이폰의 기본 플레이어', () => {
  // 재생하지 않은 영상을 바로 열면 가로로 돌려도 영상이 커지지 않는다
  it('한 번도 재생하지 않았으면 재생이 시작된 다음에 연다', async () => {
    const player = FakeMedia.nativeFullscreen({ played: false });
    const { video } = await openDetail();
    fireEvent.click(button('전체 화면'));
    await settle();
    expect(FakeMedia.playCount(video)).toBe(1);
    expect(player.opened()).toBe(0);

    await act(async () => player.begin());
    expect(player.opened()).toBe(1);
  });

  it('재생한 적이 있으면 바로 열고, 멈춘 영상을 재생하지 않는다', async () => {
    const player = FakeMedia.nativeFullscreen({ played: true });
    const { video } = await openDetail();
    fireEvent.click(button('전체 화면'));
    expect(player.opened()).toBe(1);
    await settle();
    expect(FakeMedia.playCount(video)).toBe(0);
  });

  it('재생할 수 없으면 열지 않는다', async () => {
    const player = FakeMedia.nativeFullscreen({ played: false });
    await openDetail();
    fireEvent.click(button('전체 화면'));
    await act(async () => player.refuse());
    expect(player.opened()).toBe(0);
    expect(button('전체 화면')).toBeInTheDocument();
  });
});
