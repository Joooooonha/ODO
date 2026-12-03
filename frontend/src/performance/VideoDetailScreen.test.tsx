import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeMedia } from '../test/fakeMedia';
import { openApp, refreshOk } from '../test/openApp';
import { performanceServer } from '../test/performanceApi';
import { server } from '../test/server';
import { videoServer } from '../test/videoApi';

// 08_PracticeVideo_spec.md 화면 섹션의 "영상 상세", "기록과 재생 주소", "올린 디렉터의 더 보기", "상태별 화면". DESIGN.md 6번 "영상 플레이어"
// 31번 영상은 김서연이 올림(내가 대상자), 29번은 내가 올림(mine)

beforeEach(() => FakeMedia.install());
afterEach(() => {
  vi.useRealTimers();
  FakeMedia.restore();
});

type Options = Parameters<typeof videoServer>[0];

async function openDetail(options: Options = {}, id = 31) {
  server.use(refreshOk);
  performanceServer();
  const api = videoServer(options);
  const app = openApp(`/teams/7/videos/${id}`);
  await screen.findByRole('slider', { name: '재생 위치' });
  return { ...app, api, video: FakeMedia.element() };
}

describe('영상 정보', () => {
  it('제목과 "곡 이름 · 기수 올린 사람 · 재생 N회"(기수는 명단에서)와 설명을 보여 준다', async () => {
    await openDetail();
    expect(screen.getByTestId('screen-video-detail')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { level: 1, name: 'Supernova 후렴 정면' })).toBeInTheDocument();
    expect(await screen.findByText('Supernova · 23기 김서연 · 재생 14회')).toBeInTheDocument();
    expect(screen.getByText('0:40부터 대형 이동')).toBeInTheDocument();
  });

  it('설명이 없으면 설명 줄을 두지 않는다', async () => {
    await openDetail({}, 29);
    await screen.findByRole('heading', { level: 1, name: 'Hype Boy 1절 정면' });
    expect(screen.queryByText('0:40부터 대형 이동')).not.toBeInTheDocument();
    expect(screen.queryByTestId('video-description')).not.toBeInTheDocument();
  });

  it('코멘트 자리에는 안내 "코멘트는 곧 만나요"를 둔다(코멘트는 다음 PR)', async () => {
    await openDetail();
    expect(within(screen.getByTestId('video-comments')).getByText('코멘트는 곧 만나요')).toBeInTheDocument();
  });
});

describe('플레이어', () => {
  it('받은 재생 주소로 영상을 재생하고, 브라우저 기본 컨트롤은 쓰지 않는다', async () => {
    const { video, api } = await openDetail();
    expect(video).toHaveAttribute('src', api.playbackUrls[0]);
    expect(video).not.toHaveAttribute('controls');
    expect(video).toHaveAttribute('playsinline');
  });

  it('가운데 버튼으로 재생하고 일시 정지한다(이름이 "재생"과 "일시 정지"로 바뀐다)', async () => {
    const { video } = await openDetail();
    fireEvent.click(screen.getByRole('button', { name: '재생' }));
    expect(FakeMedia.playCount(video)).toBe(1);
    fireEvent.click(await screen.findByRole('button', { name: '일시 정지' }));
    expect(FakeMedia.pauseCount(video)).toBe(1);
    expect(await screen.findByRole('button', { name: '재생' })).toBeInTheDocument();
  });

  it('현재 위치와 전체 길이를 m:ss로 보여 주고, 막대는 이름과 현재 값을 읽어 준다', async () => {
    const { video } = await openDetail();
    act(() => FakeMedia.loadMetadata(video, 125));
    act(() => FakeMedia.timeUpdate(video, 24));
    const slider = screen.getByRole('slider', { name: '재생 위치' });
    expect(slider).toHaveAttribute('aria-valuemin', '0');
    expect(slider).toHaveAttribute('aria-valuemax', '125');
    expect(slider).toHaveAttribute('aria-valuenow', '24');
    expect(slider).toHaveAttribute('aria-valuetext', '0:24 / 2:05');
    expect(screen.getByText('0:24')).toBeInTheDocument();
    expect(screen.getByText('2:05')).toBeInTheDocument();
  });

  it('막대에서 오른쪽, 왼쪽 화살표로 5초씩 옮기고, 0초 아래로는 가지 않는다', async () => {
    const { video } = await openDetail();
    act(() => FakeMedia.loadMetadata(video, 125));
    act(() => FakeMedia.timeUpdate(video, 3));
    const slider = screen.getByRole('slider', { name: '재생 위치' });
    fireEvent.keyDown(slider, { key: 'ArrowRight' });
    expect(FakeMedia.currentTime(video)).toBe(8);
    fireEvent.keyDown(slider, { key: 'ArrowLeft' });
    fireEvent.keyDown(slider, { key: 'ArrowLeft' });
    expect(FakeMedia.currentTime(video)).toBe(0);
  });

  it('화면 어디서든 스페이스는 재생과 일시 정지, 화살표는 5초 이동이다', async () => {
    const { video } = await openDetail();
    act(() => FakeMedia.loadMetadata(video, 125));
    fireEvent.keyDown(document.body, { key: ' ' });
    expect(FakeMedia.playCount(video)).toBe(1);
    fireEvent.keyDown(document.body, { key: ' ' });
    expect(FakeMedia.pauseCount(video)).toBe(1);
    fireEvent.keyDown(document.body, { key: 'ArrowRight' });
    expect(FakeMedia.currentTime(video)).toBe(5);
  });

  it('입력칸에 포커스가 있으면 스페이스와 화살표가 영상을 움직이지 않는다', async () => {
    const { video } = await openDetail();
    act(() => FakeMedia.loadMetadata(video, 125));
    const input = document.createElement('textarea');
    document.body.append(input);
    input.focus();
    fireEvent.keyDown(input, { key: ' ' });
    fireEvent.keyDown(input, { key: 'ArrowRight' });
    expect(FakeMedia.playCount(video)).toBe(0);
    expect(FakeMedia.currentTime(video)).toBe(0);
    input.remove();
  });

  it('전체 화면 버튼은 플레이어를 전체 화면으로 연다', async () => {
    const calls = FakeMedia.stubFullscreen();
    await openDetail();
    fireEvent.click(screen.getByRole('button', { name: '전체 화면' }));
    expect(calls).toHaveLength(1);
    expect(calls[0]).toBe(screen.getByTestId('video-player'));
  });

  it('재생 중에는 3초 뒤 컨트롤이 숨고(뒤로 버튼만 남고), 영상을 누르면 다시 보인다', async () => {
    const { video } = await openDetail();
    const player = screen.getByTestId('video-player');
    expect(player).toHaveAttribute('data-controls', 'visible');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    fireEvent.click(screen.getByRole('button', { name: '재생' }));
    expect(FakeMedia.isPaused(video)).toBe(false);
    await act(async () => vi.advanceTimersByTimeAsync(2_999));
    expect(player).toHaveAttribute('data-controls', 'visible');
    await act(async () => vi.advanceTimersByTimeAsync(1));
    expect(player).toHaveAttribute('data-controls', 'hidden');
    expect(screen.getByRole('button', { name: '뒤로' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '일시 정지' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '전체 화면' })).not.toBeInTheDocument();
    fireEvent.click(video);
    expect(player).toHaveAttribute('data-controls', 'visible');
    expect(screen.getByRole('button', { name: '일시 정지' })).toBeInTheDocument();
  });

  it('일시 정지 중에는 컨트롤이 숨지 않는다', async () => {
    await openDetail();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await act(async () => vi.advanceTimersByTimeAsync(10_000));
    expect(screen.getByTestId('video-player')).toHaveAttribute('data-controls', 'visible');
  });

  it('뒤로 버튼은 앞 화면이 없으면 공연의 영상 탭으로 간다', async () => {
    const { router } = await openDetail();
    fireEvent.click(screen.getByRole('button', { name: '뒤로' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/teams/7/performances/3/videos'));
  });
});

describe('기록', () => {
  it('화면에 들어오면 시청 확인을 한 번 기록한다(올린 디렉터가 들어와도 부른다)', async () => {
    const { api } = await openDetail({}, 29);
    await waitFor(() => expect(api.calls).toContain('PUT /api/practice-videos/29/views/me'));
    expect(api.calls.filter((call) => call.includes('views/me'))).toHaveLength(1);
  });

  it('처음 재생할 때 재생 수를 한 번 올리고 화면의 재생 수에 1을 더한다. 다시 재생해도 부르지 않는다', async () => {
    const { api } = await openDetail();
    expect(await screen.findByText('Supernova · 23기 김서연 · 재생 14회')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '재생' }));
    await waitFor(() => expect(api.calls).toContain('POST /api/practice-videos/31/plays'));
    expect(await screen.findByText('Supernova · 23기 김서연 · 재생 15회')).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: '일시 정지' }));
    fireEvent.click(await screen.findByRole('button', { name: '재생' }));
    await act(async () => {});
    expect(api.calls.filter((call) => call.includes('/plays'))).toHaveLength(1);
    expect(screen.getByText('Supernova · 23기 김서연 · 재생 15회')).toBeInTheDocument();
  });

  it('시청 확인과 재생 수 기록이 실패해도 화면에 알리지 않는다', async () => {
    const fail = () => HttpResponse.json({ code: 'X' }, { status: 500 });
    const { api } = await openDetail({ recordViewResponse: fail, recordPlayResponse: fail });
    await waitFor(() => expect(api.calls).toContain('PUT /api/practice-videos/31/views/me'));
    fireEvent.click(screen.getByRole('button', { name: '재생' }));
    await waitFor(() => expect(api.calls).toContain('POST /api/practice-videos/31/plays'));
    await act(async () => {});
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

const MESSAGE = '이 브라우저에서 재생할 수 없는 영상이에요';

describe('재생 주소와 재생 오류', () => {
  it('재생이 멈췄는데 주소가 이미 만료됐으면 상세를 다시 불러 주소만 바꾸고, 재생 위치를 이어 간다', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-02T00:00:00Z'));
    const { video, api } = await openDetail({ expiresAt: '2026-12-01T00:00:00Z' });
    act(() => FakeMedia.loadMetadata(video, 125));
    fireEvent.click(screen.getByRole('button', { name: '재생' }));
    act(() => FakeMedia.timeUpdate(video, 24));
    act(() => FakeMedia.fail(video, 4));
    await waitFor(() => expect(api.detailCalls).toBe(2));
    await waitFor(() => expect(video).toHaveAttribute('src', api.playbackUrls[1]));
    expect(api.playbackUrls[1]).not.toBe(api.playbackUrls[0]);
    act(() => FakeMedia.loadMetadata(video, 125));
    expect(FakeMedia.currentTime(video)).toBe(24);
    expect(FakeMedia.playCount(video)).toBeGreaterThanOrEqual(2);
  });

  it('만료된 주소로 재생을 누르면 먼저 새 주소를 받은 뒤 재생한다', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-02T00:00:00Z'));
    const { video, api } = await openDetail({ expiresAt: '2026-12-01T00:00:00Z' });
    expect(api.detailCalls).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: '재생' }));
    await waitFor(() => expect(api.detailCalls).toBe(2));
    await waitFor(() => expect(video).toHaveAttribute('src', api.playbackUrls[1]));
    await waitFor(() => expect(FakeMedia.playCount(video)).toBe(1));
  });

  it('만료로 보이지 않아도 재생이 주소 오류로 멈추면 한 번은 새 주소를 받아 보고, 안내는 띄우지 않는다(기기 시계가 늦은 경우)', async () => {
    const { video, api } = await openDetail();
    act(() => FakeMedia.fail(video, 4));
    await waitFor(() => expect(api.detailCalls).toBe(2));
    await waitFor(() => expect(video).toHaveAttribute('src', api.playbackUrls[1]));
    expect(screen.queryByText('이 브라우저에서 재생할 수 없는 영상이에요')).not.toBeInTheDocument();
  });

  it('새 주소로도 재생이 오류면 "이 브라우저에서 재생할 수 없는 영상이에요"와 "다시 불러오기"를 보여 준다', async () => {
    const { video, api } = await openDetail();
    act(() => FakeMedia.fail(video, 4));
    await waitFor(() => expect(api.detailCalls).toBe(2));
    await waitFor(() => expect(video).toHaveAttribute('src', api.playbackUrls[1]));
    act(() => FakeMedia.fail(video, 4));
    expect(await screen.findByText('이 브라우저에서 재생할 수 없는 영상이에요')).toBeInTheDocument();
    expect(api.detailCalls).toBe(2);
    // 코멘트 자리는 그대로 쓸 수 있다
    expect(screen.getByTestId('video-comments')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '다시 불러오기' }));
    await waitFor(() => expect(api.detailCalls).toBe(3));
  });

  it('재생하던 주소가 만료돼 오류가 나면 새 주소를 받아 이어 보고, 이어 재생하다 또 만료돼도 한 번 더 받아 이어 본다', async () => {
    const { api, video } = await openDetail();
    act(() => FakeMedia.loadMetadata(video, 125));
    fireEvent.click(screen.getByRole('button', { name: '재생' }));
    act(() => FakeMedia.timeUpdate(video, 24));
    // 첫 번째 만료
    act(() => FakeMedia.fail(video, 4));
    await waitFor(() => expect(api.detailCalls).toBe(2));
    await waitFor(() => expect(video).toHaveAttribute('src', api.playbackUrls[1]));
    act(() => FakeMedia.loadMetadata(video, 125));
    expect(FakeMedia.currentTime(video)).toBe(24);
    expect(FakeMedia.playCount(video)).toBeGreaterThanOrEqual(2);
    // 새 주소로 재생이 이어졌다가(재생이 시작되면 다시 받을 수 있는 상태가 된다) 한참 뒤 또 만료
    act(() => FakeMedia.timeUpdate(video, 60));
    act(() => FakeMedia.fail(video, 4));
    await waitFor(() => expect(api.detailCalls).toBe(3));
    await waitFor(() => expect(video).toHaveAttribute('src', api.playbackUrls[2]));
    act(() => FakeMedia.loadMetadata(video, 125));
    expect(FakeMedia.currentTime(video)).toBe(60);
    expect(screen.queryByText(MESSAGE)).not.toBeInTheDocument();
  });

  it('같은 주소가 두 번 실패하면 더 받지 않고 안내를 띄운다', async () => {
    // 서버가 새로 받아도 같은 주소를 돌려주는 경우(상세는 부를 때마다 같은 주소)
    const same = () =>
      HttpResponse.json({
        id: 31,
        performanceId: 3,
        songId: 13,
        songName: 'Supernova',
        title: 'Supernova 후렴 정면',
        description: null,
        uploaderAccountId: 50,
        uploaderName: '김서연',
        status: 'READY',
        uploadedAt: '2026-11-26T10:00:00Z',
        playCount: 14,
        mine: false,
        viewedByMe: false,
        playback: { url: 'https://r2.example/play/31', expiresAt: '2099-01-01T00:00:00Z' },
      });
    const { api, video } = await openDetail({ detailResponses: [same, same, same, same] });
    act(() => FakeMedia.fail(video, 4));
    await waitFor(() => expect(api.detailCalls).toBe(2));
    // 받는 중에 겹친 오류는 받은 결과로 이어 가므로, 같은 주소로 다시 실패한 오류가 처리돼 안내가 뜰 때까지 알린다
    await waitFor(() => {
      act(() => FakeMedia.fail(video, 4));
      expect(screen.getByText(MESSAGE)).toBeInTheDocument();
    });
    expect(api.detailCalls).toBe(2);
    expect(video).toHaveAttribute('src', 'https://r2.example/play/31');
  });
});

describe('올린 디렉터의 더 보기', () => {
  async function openMenu() {
    const opened = await openDetail({}, 29);
    fireEvent.click(await screen.findByRole('button', { name: '더 보기' }));
    const menu = await screen.findByRole('dialog', { name: '더 보기' });
    return { ...opened, menu };
  }

  it('올린 디렉터에게만 더 보기 버튼이 있다', async () => {
    await openDetail({}, 31);
    expect(screen.queryByRole('button', { name: '더 보기' })).not.toBeInTheDocument();
  });

  it('메뉴는 "정보 수정", "시청 현황", 맨 아래 위험 색의 "삭제"다', async () => {
    const { menu } = await openMenu();
    const items = within(menu)
      .getAllByRole('button')
      .filter((b) => ['정보 수정', '시청 현황', '삭제'].includes(b.textContent ?? ''));
    expect(items.map((item) => item.textContent)).toEqual(['정보 수정', '시청 현황', '삭제']);
    expect(items[2]).toHaveAttribute('data-danger', 'true');
  });

  it('"정보 수정"은 정보 수정 화면으로 간다', async () => {
    const { menu, router } = await openMenu();
    fireEvent.click(within(menu).getByRole('button', { name: '정보 수정' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/teams/7/videos/29/edit'));
  });

  it('"시청 현황"은 시청 현황 화면으로 간다', async () => {
    const { menu, router } = await openMenu();
    fireEvent.click(within(menu).getByRole('button', { name: '시청 현황' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/teams/7/videos/29/views'));
  });

  it('"삭제"는 확인 대화상자(제목, 설명, "취소"와 "삭제")를 거친다', async () => {
    const { menu, api } = await openMenu();
    fireEvent.click(within(menu).getByRole('button', { name: '삭제' }));
    const dialog = await screen.findByRole('alertdialog', { name: '이 영상을 삭제할까요?' });
    expect(dialog).toHaveAccessibleDescription('달린 코멘트도 함께 지워지고 되돌릴 수 없어요');
    expect(within(dialog).getByRole('button', { name: '삭제' })).toHaveAttribute('data-variant', 'danger');
    fireEvent.click(within(dialog).getByRole('button', { name: '취소' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(api.calls.some((call) => call.startsWith('DELETE'))).toBe(false);
  });

  it('삭제하면 공연의 영상 탭으로 돌아가고 토스트 "영상을 삭제했어요"를 띄운다', async () => {
    const { menu, api, router } = await openMenu();
    fireEvent.click(within(menu).getByRole('button', { name: '삭제' }));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: '삭제' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/teams/7/performances/3/videos'));
    expect(await screen.findByText('영상을 삭제했어요')).toBeInTheDocument();
    expect(api.calls).toContain('DELETE /api/practice-videos/29');
  });

  it('이미 지워진 영상(404)이면 삭제된 것으로 보고 영상 탭으로 간다', async () => {
    const { menu, router } = await openMenu();
    server.use(
      http.delete('/api/practice-videos/29', () =>
        HttpResponse.json({ code: 'PRACTICE_VIDEO_NOT_FOUND' }, { status: 404 }),
      ),
    );
    fireEvent.click(within(menu).getByRole('button', { name: '삭제' }));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: '삭제' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/teams/7/performances/3/videos'));
  });

  it('삭제하지 못하면 대화상자를 닫고 토스트로 공통 문구를 띄우며 화면에 남는다', async () => {
    const { menu, router } = await openMenu();
    server.use(http.delete('/api/practice-videos/29', () => HttpResponse.json({ code: 'X' }, { status: 500 })));
    fireEvent.click(within(menu).getByRole('button', { name: '삭제' }));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: '삭제' }));
    expect(await screen.findByText('문제가 생겨 처리하지 못했어요. 다시 시도해 주세요')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(router.state.location.pathname).toBe('/teams/7/videos/29');
  });
});

describe('상태 화면', () => {
  const missingLink = () => screen.findByRole('link', { name: '영상 목록으로' });

  it('없거나 볼 수 없는 영상(404)이면 "찾을 수 없는 영상이에요"와 "영상 목록으로"를 보여 준다', async () => {
    server.use(refreshOk);
    performanceServer();
    videoServer({ detailResponses: [() => HttpResponse.json({ code: 'PRACTICE_VIDEO_NOT_FOUND' }, { status: 404 })] });
    openApp('/teams/7/videos/31');
    expect(await screen.findByRole('heading', { name: '찾을 수 없는 영상이에요' })).toBeInTheDocument();
    expect(await missingLink()).toHaveAttribute('href', '/teams/7/performances');
  });

  it('내가 올리는 중인 영상(409)이면 "아직 올리는 중인 영상이에요"와 "업로드가 끝나면 볼 수 있어요"', async () => {
    server.use(refreshOk);
    performanceServer();
    videoServer({ detailResponses: [() => HttpResponse.json({ code: 'PRACTICE_VIDEO_NOT_READY' }, { status: 409 })] });
    openApp('/teams/7/videos/40');
    expect(await screen.findByRole('heading', { name: '아직 올리는 중인 영상이에요' })).toBeInTheDocument();
    expect(screen.getByText('업로드가 끝나면 볼 수 있어요')).toBeInTheDocument();
    expect(await missingLink()).toBeInTheDocument();
  });

  it('그 밖의 오류면 "불러오지 못했어요"와 "다시 불러오기"를 보여 주고, 누르면 채운다', async () => {
    server.use(refreshOk);
    performanceServer();
    // 포커스 변화로 새로 읽어도 결과가 같도록, 호출 횟수가 아니라 "다시 불러오기"를 누른 뒤부터 성공하게 한다
    let failing = true;
    videoServer();
    server.use(
      http.get('/api/practice-videos/31', () =>
        failing ? HttpResponse.json({ code: 'X' }, { status: 500 }) : HttpResponse.json(detailBody()),
      ),
    );
    openApp('/teams/7/videos/31');
    const retry = await screen.findByRole('button', { name: '다시 불러오기' });
    failing = false;
    fireEvent.click(retry);
    expect(await screen.findByRole('slider', { name: '재생 위치' })).toBeInTheDocument();
  });

  it('처음 불러오는 동안 뼈대 화면(상태 "불러오는 중")을 보여 준다', async () => {
    server.use(refreshOk);
    performanceServer();
    videoServer();
    server.use(http.get('/api/practice-videos/31', async () => new Promise(() => {})));
    openApp('/teams/7/videos/31');
    expect(await screen.findByRole('status', { name: /불러오는 중/ }, { timeout: 3_000 })).toBeInTheDocument();
  });
});

function detailBody() {
  return {
    id: 31,
    performanceId: 3,
    songId: 13,
    songName: 'Supernova',
    title: 'Supernova 후렴 정면',
    description: null,
    uploaderAccountId: 50,
    uploaderName: '김서연',
    status: 'READY',
    uploadedAt: '2026-11-26T10:00:00Z',
    playCount: 14,
    mine: false,
    viewedByMe: false,
    playback: { url: 'https://r2.example/play/31', expiresAt: '2099-01-01T00:00:00Z' },
  };
}
