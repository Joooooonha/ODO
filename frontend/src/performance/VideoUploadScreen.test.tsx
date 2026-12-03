import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeXhr } from '../test/fakeXhr';
import { openApp, refreshOk } from '../test/openApp';
import { performanceServer } from '../test/performanceApi';
import { server } from '../test/server';
import { videoServer } from '../test/videoApi';
import { resetUploads } from './uploadStore';

// 08_PracticeVideo_spec.md 화면 섹션의 "영상 올리기", "상태별 화면"의 영상 올리기 행. API: 업로드 시작, R2 PUT, 업로드 완료

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-01T03:00:00Z'));
  FakeXhr.install();
  resetUploads();
});

afterEach(() => {
  vi.useRealTimers();
  resetUploads();
});

async function openUpload(
  options: { video?: Parameters<typeof videoServer>[0]; performance?: Parameters<typeof performanceServer>[0] } = {},
) {
  server.use(refreshOk);
  const performance = performanceServer(options.performance);
  const api = videoServer(options.video);
  const app = openApp('/teams/7/performances/3/videos/new');
  await screen.findByRole('heading', { level: 1, name: '영상 올리기' });
  await screen.findByRole('combobox', { name: '곡' });
  return { ...app, api, performance };
}

const GB = 1024 * 1024 * 1024;
function videoFile(name = '후렴 연습.mp4', bytes = 1000, type = 'video/mp4') {
  const file = new File(['x'], name, { type });
  Object.defineProperty(file, 'size', { value: bytes });
  return file;
}
const chooseFile = (file: File) =>
  fireEvent.change(screen.getByLabelText('영상', { selector: 'input[type="file"]' }), { target: { files: [file] } });
const submit = () => fireEvent.click(screen.getByRole('button', { name: '영상 올리기' }));
async function chooseSong(name = 'Hype Boy (Remix)') {
  fireEvent.click(screen.getByRole('combobox', { name: '곡' }));
  fireEvent.click(await screen.findByRole('option', { name }));
}
async function fillValid() {
  await chooseSong();
  fireEvent.change(screen.getByRole('textbox', { name: '제목' }), { target: { value: 'Hype Boy 후렴' } });
  fireEvent.change(screen.getByRole('textbox', { name: '설명' }), { target: { value: '0:40부터 대형 이동' } });
  chooseFile(videoFile());
  await screen.findByText('후렴 연습.mp4');
}

describe('모양', () => {
  it('곡, 제목(n/100), 설명(n/100), 영상 파일 칸과 안내, 아래 고정 주요 버튼 "영상 올리기"가 있다', async () => {
    await openUpload();
    expect(screen.getByTestId('screen-video-upload')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '뒤로' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: '곡' })).toBeInTheDocument();
    expect(screen.getByText('내가 담당하는 곡만 고를 수 있어요')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: '제목' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: '설명' })).toBeInTheDocument();
    expect(screen.getAllByTestId('char-count').map((node) => node.textContent)).toEqual(['0/100', '0/100']);
    expect(screen.getByRole('button', { name: '영상 고르기' })).toBeInTheDocument();
    expect(screen.getByText('mp4, mov · 1GB까지')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '영상 올리기' })).toHaveAttribute('data-variant', 'primary');
  });

  it('곡 목록에는 내가 담당하는(mine) 곡만 있다', async () => {
    await openUpload();
    fireEvent.click(screen.getByRole('combobox', { name: '곡' }));
    const list = await screen.findByRole('listbox');
    expect(
      within(list)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Hype Boy (Remix)']);
  });

  it('담당하는 곡이 없으면 입력칸 대신 "먼저 곡을 만들어 보세요"와 "곡 만들기"(곡 탭에서 만들기 시트를 연다)', async () => {
    server.use(refreshOk);
    performanceServer({ songs: [] });
    videoServer();
    const { router } = openApp('/teams/7/performances/3/videos/new');
    expect(await screen.findByRole('heading', { name: '먼저 곡을 만들어 보세요' })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: '제목' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '영상 올리기' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: '곡 만들기' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/teams/7/performances/3/songs'));
    expect(await screen.findByRole('dialog', { name: '곡 만들기' })).toBeInTheDocument();
  });
});

describe('보내기 전 확인', () => {
  it('비워 두고 누르면 칸마다 오류를 보여 주고 보내지 않는다', async () => {
    const { api } = await openUpload();
    submit();
    expect(await screen.findByText('곡을 골라 주세요')).toBeInTheDocument();
    expect(screen.getByText('이모지 없이 100자까지 써 주세요')).toBeInTheDocument();
    expect(screen.getByText('영상을 골라 주세요')).toBeInTheDocument();
    expect(api.calls).toEqual([]);
  });

  it('1GB를 넘는 파일, 형식이 다른 파일은 고르지 않고 칸 아래에 알린다', async () => {
    await openUpload();
    chooseFile(videoFile('큰.mp4', GB + 1));
    expect(await screen.findByText('1GB까지 올릴 수 있어요')).toBeInTheDocument();
    chooseFile(videoFile('a.webm', 100, 'video/webm'));
    expect(await screen.findByText('mp4나 mov 영상만 올릴 수 있어요')).toBeInTheDocument();
    expect(screen.queryByText('큰.mp4')).not.toBeInTheDocument();
  });

  it('이모지가 든 제목은 보내지 않고 칸 아래에 알린다', async () => {
    const { api } = await openUpload();
    await fillValid();
    fireEvent.change(screen.getByRole('textbox', { name: '제목' }), { target: { value: '후렴 😀' } });
    submit();
    expect(await screen.findByText('이모지 없이 100자까지 써 주세요')).toBeInTheDocument();
    expect(api.calls).toEqual([]);
  });
});

describe('올리기', () => {
  it('누르면 업로드를 시작하고 바로 영상 탭으로 돌아간다. 그 탭의 "올리는 중"에서 진행률이 오른다', async () => {
    const { api, router } = await openUpload();
    await fillValid();
    submit();
    await waitFor(() => expect(router.state.location.pathname).toBe('/teams/7/performances/3/videos'));
    expect(api.bodies).toEqual([
      {
        songId: 12,
        title: 'Hype Boy 후렴',
        description: '0:40부터 대형 이동',
        fileSize: 1000,
        contentType: 'video/mp4',
      },
    ]);
    const uploading = await screen.findByRole('region', { name: /올리는 중/ });
    expect(within(uploading).getByText('Hype Boy 후렴')).toBeInTheDocument();
    expect(within(uploading).getByText('0%')).toBeInTheDocument();
    act(() => FakeXhr.last.progress(500, 1000));
    expect(await within(uploading).findByText('50%')).toBeInTheDocument();
    expect(FakeXhr.last.url).toBe('https://r2.example/upload/50');
  });

  it('다 보내면 완료를 부르고 토스트 "영상을 올렸어요"를 띄우며, 그 영상이 날짜 묶음으로 옮겨 간다', async () => {
    const { api } = await openUpload();
    await fillValid();
    submit();
    await screen.findByRole('region', { name: /올리는 중/ });
    act(() => FakeXhr.last.finish());
    expect(await screen.findByText('영상을 올렸어요')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('region', { name: /올리는 중/ })).not.toBeInTheDocument());
    const day = await screen.findByRole('region', { name: /어제/ });
    expect(within(day).getByText('Hype Boy 후렴')).toBeInTheDocument();
    expect(api.calls).toContain('POST /api/practice-videos/50/upload-completion');
  });

  it('다른 화면으로 가도 업로드는 계속된다(탭을 떠나 팀 탭에 가도 끝까지 보내고 완료한다)', async () => {
    const { api, router } = await openUpload();
    await fillValid();
    submit();
    await screen.findByRole('region', { name: /올리는 중/ });
    await act(async () => {
      await router.navigate({ to: '/teams/7' });
    });
    act(() => FakeXhr.last.finish());
    await waitFor(() => expect(api.calls).toContain('POST /api/practice-videos/50/upload-completion'));
    expect(await screen.findByText('영상을 올렸어요')).toBeInTheDocument();
  });
});

describe('업로드 시작이 거절됨', () => {
  async function rejectWith(code: string, status: number) {
    const opened = await openUpload({ video: { startResponse: () => HttpResponse.json({ code }, { status }) } });
    await fillValid();
    submit();
    return opened;
  }

  it('INVALID_SONG: 버튼 바로 위에 "고른 곡이 삭제됐어요. 곡을 다시 골라 주세요". 입력은 지우지 않는다', async () => {
    const { router } = await rejectWith('INVALID_SONG', 400);
    expect(await screen.findByRole('alert')).toHaveTextContent('고른 곡이 삭제됐어요. 곡을 다시 골라 주세요');
    expect(router.state.location.pathname).toBe('/teams/7/performances/3/videos/new');
    expect(screen.getByRole('textbox', { name: '제목' })).toHaveValue('Hype Boy 후렴');
    expect(screen.getByText('후렴 연습.mp4')).toBeInTheDocument();
  });

  it.each([
    ['NOT_DIRECTOR', 403],
    ['NOT_SONG_DIRECTOR', 403],
  ])('%s: "이 곡에 영상을 올릴 권한이 없어요"', async (code, status) => {
    await rejectWith(code, status);
    expect(await screen.findByRole('alert')).toHaveTextContent('이 곡에 영상을 올릴 권한이 없어요');
  });

  it('제목 오류(INVALID_PRACTICE_VIDEO_TITLE)는 제목 칸 아래에 알린다', async () => {
    await rejectWith('INVALID_PRACTICE_VIDEO_TITLE', 400);
    expect(await screen.findByText('이모지 없이 100자까지 써 주세요')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: '제목' })).toHaveAttribute('aria-invalid', 'true');
  });

  it('크기와 형식 오류(INVALID_PRACTICE_VIDEO_FILE_SIZE, UNSUPPORTED_PRACTICE_VIDEO_TYPE)는 파일 칸 아래에 알린다', async () => {
    await rejectWith('INVALID_PRACTICE_VIDEO_FILE_SIZE', 400);
    expect(await screen.findByText('1GB까지 올릴 수 있어요')).toBeInTheDocument();
  });

  it('그 밖의 오류는 공통 문구를 보여 주고 입력은 지우지 않는다', async () => {
    await rejectWith('SOMETHING', 500);
    expect(await screen.findByRole('alert')).toHaveTextContent('문제가 생겨 처리하지 못했어요. 다시 시도해 주세요');
    expect(screen.getByRole('textbox', { name: '제목' })).toHaveValue('Hype Boy 후렴');
  });
});

describe('쓰던 내용', () => {
  it('입력한 것이 있는데 뒤로 가면 버릴지 묻는다', async () => {
    await openUpload();
    fireEvent.change(screen.getByRole('textbox', { name: '제목' }), { target: { value: '쓰던 제목' } });
    fireEvent.click(screen.getByRole('button', { name: '뒤로' }));
    await screen.findByRole('alertdialog', { name: '쓰던 내용을 버릴까요?' });
  });

  it('입력한 것이 없으면 묻지 않는다', async () => {
    const { router } = await openUpload();
    fireEvent.click(screen.getByRole('button', { name: '뒤로' }));
    await waitFor(() => expect(router.state.location.pathname).not.toBe('/teams/7/performances/3/videos/new'));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });
});
