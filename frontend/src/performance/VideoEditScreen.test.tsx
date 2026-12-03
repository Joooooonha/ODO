import { fireEvent, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { openApp, refreshOk } from '../test/openApp';
import { performanceServer } from '../test/performanceApi';
import { server } from '../test/server';
import { videoServer } from '../test/videoApi';

// 08_PracticeVideo_spec.md 화면 섹션의 "영상 정보 수정", 상태별 화면의 영상 정보 수정 행. API: 영상 상세(처음 값), 영상 수정
// 29번 영상은 내가 올렸다(제목 "Hype Boy 1절 정면"). 설명은 이 테스트에서 "기존 설명"으로 채운다

type Options = Parameters<typeof videoServer>[0];

async function openEdit(options: Options = {}, id = 29) {
  server.use(refreshOk);
  performanceServer();
  const api = videoServer({ descriptions: { 29: '기존 설명' }, ...options });
  const app = openApp(`/teams/7/videos/${id}/edit`);
  await screen.findByRole('heading', { level: 1, name: '영상 정보 수정' });
  return { ...app, api };
}

const title = () => screen.getByRole('textbox', { name: '제목' });
const description = () => screen.getByRole('textbox', { name: '설명' });
const save = () => fireEvent.click(screen.getByRole('button', { name: '저장' }));

describe('모양', () => {
  it('제목(n/100)과 설명(n/100) 칸에 지금 값을 채워 두고, 아래 고정 주요 버튼 "저장"이 있다', async () => {
    await openEdit();
    expect(screen.getByTestId('screen-video-edit')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '뒤로' })).toBeInTheDocument();
    await waitFor(() => expect(title()).toHaveValue('Hype Boy 1절 정면'));
    expect(description()).toHaveValue('기존 설명');
    expect(screen.getAllByTestId('char-count').map((node) => node.textContent)).toEqual(['14/100', '5/100']);
    expect(screen.getByRole('button', { name: '저장' })).toHaveAttribute('data-variant', 'primary');
  });

  it('곡이나 파일을 바꾸는 칸은 없다', async () => {
    await openEdit();
    expect(screen.queryByRole('combobox', { name: '곡' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '영상 고르기' })).not.toBeInTheDocument();
  });
});

describe('보내기 전 확인', () => {
  it('제목을 비우면 칸 아래에 오류를 보여 주고 보내지 않는다', async () => {
    const { api } = await openEdit();
    await waitFor(() => expect(title()).toHaveValue('Hype Boy 1절 정면'));
    fireEvent.change(title(), { target: { value: '   ' } });
    save();
    expect(await screen.findByText('이모지 없이 100자까지 써 주세요')).toBeInTheDocument();
    expect(title()).toHaveAttribute('aria-invalid', 'true');
    expect(api.calls.some((call) => call.startsWith('PUT /api/practice-videos/29') && !call.includes('views'))).toBe(
      false,
    );
  });

  it('이모지가 든 제목은 보내지 않고 칸 아래에 알린다', async () => {
    const { api } = await openEdit();
    await waitFor(() => expect(title()).toHaveValue('Hype Boy 1절 정면'));
    fireEvent.change(title(), { target: { value: '후렴 🔥' } });
    save();
    expect(await screen.findByText('이모지 없이 100자까지 써 주세요')).toBeInTheDocument();
    expect(api.bodies).toHaveLength(0);
  });
});

describe('저장', () => {
  it('고친 제목과 설명을 보내고, 영상 상세로 돌아가 토스트 "저장했어요"를 띄운다', async () => {
    const { api, router } = await openEdit();
    await waitFor(() => expect(title()).toHaveValue('Hype Boy 1절 정면'));
    fireEvent.change(title(), { target: { value: '  Hype Boy 1절 (수정)  ' } });
    fireEvent.change(description(), { target: { value: '0:10부터 보세요' } });
    save();
    await waitFor(() => expect(router.state.location.pathname).toBe('/teams/7/videos/29'));
    expect(await screen.findByText('저장했어요')).toBeInTheDocument();
    expect(api.bodies).toEqual([{ title: 'Hype Boy 1절 (수정)', description: '0:10부터 보세요' }]);
  });

  it('설명을 비우면 설명을 지우도록 null을 보낸다', async () => {
    const { api, router } = await openEdit();
    await waitFor(() => expect(description()).toHaveValue('기존 설명'));
    fireEvent.change(description(), { target: { value: '' } });
    save();
    await waitFor(() => expect(router.state.location.pathname).toBe('/teams/7/videos/29'));
    expect(api.bodies).toEqual([{ title: 'Hype Boy 1절 정면', description: null }]);
  });

  it('저장한 뒤 영상 상세는 고친 제목으로 보인다', async () => {
    await openEdit();
    await waitFor(() => expect(title()).toHaveValue('Hype Boy 1절 정면'));
    fireEvent.change(title(), { target: { value: '새 제목' } });
    save();
    expect(await screen.findByRole('heading', { level: 1, name: '새 제목' })).toBeInTheDocument();
  });
});

describe('저장이 거절됨', () => {
  async function rejectWith(code: string, status: number) {
    const opened = await openEdit({ updateResponse: () => HttpResponse.json({ code }, { status }) });
    await waitFor(() => expect(title()).toHaveValue('Hype Boy 1절 정면'));
    fireEvent.change(title(), { target: { value: '고친 제목' } });
    save();
    return opened;
  }

  it('NOT_PRACTICE_VIDEO_UPLOADER: 버튼 바로 위에 "올린 사람만 고칠 수 있어요". 입력은 지우지 않는다', async () => {
    await rejectWith('NOT_PRACTICE_VIDEO_UPLOADER', 403);
    expect(await screen.findByRole('alert')).toHaveTextContent('올린 사람만 고칠 수 있어요');
    expect(title()).toHaveValue('고친 제목');
  });

  it('INVALID_PRACTICE_VIDEO_TITLE은 제목 칸 아래에 알린다', async () => {
    await rejectWith('INVALID_PRACTICE_VIDEO_TITLE', 400);
    expect(await screen.findByText('이모지 없이 100자까지 써 주세요')).toBeInTheDocument();
    expect(title()).toHaveAttribute('aria-invalid', 'true');
  });

  it('그 밖의 오류는 공통 문구를 보여 주고 입력은 지우지 않는다', async () => {
    await rejectWith('X', 500);
    expect(await screen.findByRole('alert')).toHaveTextContent('문제가 생겨 처리하지 못했어요. 다시 시도해 주세요');
    expect(title()).toHaveValue('고친 제목');
  });
});

describe('쓰던 내용', () => {
  it('고친 것이 있는데 뒤로 가면 버릴지 묻는다', async () => {
    await openEdit();
    await waitFor(() => expect(title()).toHaveValue('Hype Boy 1절 정면'));
    fireEvent.change(title(), { target: { value: '고치는 중' } });
    fireEvent.click(screen.getByRole('button', { name: '뒤로' }));
    await screen.findByRole('alertdialog', { name: '쓰던 내용을 버릴까요?' });
  });

  it('고친 것이 없으면 묻지 않는다', async () => {
    const { router } = await openEdit();
    await waitFor(() => expect(title()).toHaveValue('Hype Boy 1절 정면'));
    fireEvent.click(screen.getByRole('button', { name: '뒤로' }));
    await waitFor(() => expect(router.state.location.pathname).not.toBe('/teams/7/videos/29/edit'));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });
});

describe('상태 화면', () => {
  it('영상이 없거나 볼 수 없으면(404) "찾을 수 없는 영상이에요"와 "영상 목록으로"를 보여 준다', async () => {
    server.use(refreshOk);
    performanceServer();
    videoServer();
    server.use(
      http.get('/api/practice-videos/29', () =>
        HttpResponse.json({ code: 'PRACTICE_VIDEO_NOT_FOUND' }, { status: 404 }),
      ),
    );
    openApp('/teams/7/videos/29/edit');
    expect(await screen.findByRole('heading', { name: '찾을 수 없는 영상이에요' })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: '영상 목록으로' })).toBeInTheDocument();
  });

  it('올린 사람이 아니면(mine이 아님) 칸을 열지 않고 "올린 사람만 고칠 수 있어요"를 보여 준다', async () => {
    await openApp31();
    expect(await screen.findByText('올린 사람만 고칠 수 있어요')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: '제목' })).not.toBeInTheDocument();
  });

  it('불러오지 못하면 "불러오지 못했어요"와 "다시 불러오기"를 보여 주고, 누르면 채운다', async () => {
    server.use(refreshOk);
    performanceServer();
    videoServer({ descriptions: { 29: '기존 설명' } });
    let failing = true;
    server.use(
      http.get('/api/practice-videos/29', ({ request }) =>
        failing
          ? HttpResponse.json({ code: 'X' }, { status: 500 })
          : HttpResponse.json({
              id: 29,
              performanceId: 3,
              songId: 12,
              songName: 'Hype Boy (Remix)',
              title: 'Hype Boy 1절 정면',
              description: null,
              uploaderAccountId: 42,
              uploaderName: '박준하',
              status: 'READY',
              uploadedAt: '2026-11-25T05:00:00Z',
              playCount: 0,
              mine: true,
              viewedByMe: null,
              playback: { url: `${request.url}/x`, expiresAt: '2099-01-01T00:00:00Z' },
            }),
      ),
    );
    openApp('/teams/7/videos/29/edit');
    const retry = await screen.findByRole('button', { name: '다시 불러오기' });
    failing = false;
    fireEvent.click(retry);
    await waitFor(() => expect(title()).toHaveValue('Hype Boy 1절 정면'));
  });
});

async function openApp31() {
  server.use(refreshOk);
  performanceServer();
  videoServer();
  openApp('/teams/7/videos/31/edit');
  await screen.findByRole('heading', { level: 1, name: '영상 정보 수정' });
}
