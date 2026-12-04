import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeXhr } from '../test/fakeXhr';
import { openApp, refreshOk } from '../test/openApp';
import { performanceServer } from '../test/performanceApi';
import { server } from '../test/server';
import { VIDEO_28, VIDEO_29, VIDEO_30, VIDEO_31, VIDEO_40, type FakeVideo, videoServer } from '../test/videoApi';
import { resetUploads, startUpload, useUploads, type UploadEntry } from './uploadStore';
import { QueryClient } from '@tanstack/react-query';

// 08_PracticeVideo_spec.md 화면 섹션의 "영상 목록(공연 상세의 영상 탭)", "상태별 화면", 업로드 중 표시(DESIGN.md 6번)

// 오늘을 한국 시간 12월 1일로 둔다(날짜 묶음 머리글이 "오늘", "어제", "11월 26일"로 나뉜다)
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

async function openVideos(
  options: { video?: Parameters<typeof videoServer>[0]; performance?: Parameters<typeof performanceServer>[0] } = {},
) {
  server.use(refreshOk);
  const performance = performanceServer(options.performance);
  const api = videoServer(options.video);
  const app = openApp('/teams/7/performances/3/videos');
  await screen.findByRole('heading', { level: 1, name: '2026 정기공연' });
  return { ...app, api, performance };
}

const dayGroup = (name: RegExp | string) => screen.findByRole('region', { name });
const rowOf = (title: string) => screen.getByText(title).closest('a, li, [data-testid="video-row"]') as HTMLElement;

function failedEntry(patch: Partial<UploadEntry>): UploadEntry {
  return {
    id: 'u1',
    teamId: 7,
    performanceId: 3,
    songId: 12,
    songName: 'Hype Boy (Remix)',
    title: 'Hype Boy 후렴',
    description: '0:40부터',
    file: new File(['x'], 'a.mp4', { type: 'video/mp4' }),
    videoId: 50,
    phase: 'failed',
    percent: 0,
    failure: 'send',
    ...patch,
  };
}

describe('영상 목록', () => {
  it('올린 날짜(한국 시간)마다 흰 묶음 하나를 최신순으로 두고, 자정을 넘긴 영상은 한국 날짜 묶음에 든다', async () => {
    await openVideos();
    const nov26 = await dayGroup(/11월 26일/);
    expect(nov26).toHaveAttribute('data-tone', 'white');
    expect(
      within(nov26)
        .getAllByRole('link')
        .map((link) => link.getAttribute('href')),
    ).toEqual(['/teams/7/videos/31', '/teams/7/videos/30', '/teams/7/videos/28']);
    const nov25 = await dayGroup(/11월 25일/);
    expect(within(nov25).getAllByRole('link')).toHaveLength(1);
    expect(nov26.compareDocumentPosition(nov25) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('행은 제목, "곡 이름 · 기수 올린 사람"(명단에서 찾은 기수), 오른쪽 "재생 N"이고 누르면 영상 상세로 간다', async () => {
    await openVideos();
    await dayGroup(/11월 26일/);
    const row = rowOf(VIDEO_31.title);
    expect(row).toHaveAttribute('href', '/teams/7/videos/31');
    expect(within(row).getByText('Supernova · 23기 김서연')).toBeInTheDocument();
    expect(within(row).getByText('재생 14')).toBeInTheDocument();
  });

  it('내가 대상자인데 아직 안 본 영상(viewedByMe가 false)에만 보지 않음 점을 붙인다', async () => {
    await openVideos();
    await dayGroup(/11월 26일/);
    expect(within(rowOf(VIDEO_31.title)).getByTestId('unseen-dot')).toBeInTheDocument();
    expect(within(rowOf(VIDEO_31.title)).getByText('보지 않은 영상')).toBeInTheDocument();
    expect(within(rowOf(VIDEO_30.title)).queryByTestId('unseen-dot')).not.toBeInTheDocument();
    expect(within(rowOf(VIDEO_29.title)).queryByTestId('unseen-dot')).not.toBeInTheDocument();
  });

  it('디렉터에게는 아래 고정 주요 버튼 "영상 올리기"(올리기 화면 링크)가 있고, 팀원에게는 없다', async () => {
    await openVideos();
    const upload = await screen.findByRole('link', { name: '영상 올리기' });
    expect(upload).toHaveAttribute('href', '/teams/7/performances/3/videos/new');
    expect(upload).toHaveAttribute('data-variant', 'primary');
  });

  it('팀원에게는 "영상 올리기"가 없다', async () => {
    await openVideos({ performance: { performanceRole: 'MEMBER' } });
    await dayGroup(/11월 26일/);
    expect(screen.queryByRole('link', { name: '영상 올리기' })).not.toBeInTheDocument();
  });
});

describe('더 불러오기(20개씩, 커서)', () => {
  const many: FakeVideo[] = Array.from({ length: 25 }, (_, index) => ({
    ...VIDEO_30,
    id: 100 + index,
    title: `연습 ${index + 1}`,
    uploadedAt: new Date(Date.UTC(2026, 10, 20, 0, 0, 0) + index * 60_000).toISOString(),
  }));

  it('처음에는 20개만 보이고, "더 보기"를 누르면 nextCursor로 나머지를 이어 붙인다', async () => {
    const { api } = await openVideos({ video: { videos: many } });
    await screen.findByText('연습 25');
    expect(screen.getAllByRole('link', { name: /^연습 / })).toHaveLength(20);
    fireEvent.click(within(screen.getByTestId('screen-performance-videos')).getByRole('button', { name: '더 보기' }));
    await waitFor(() => expect(screen.getAllByRole('link', { name: /^연습 / })).toHaveLength(25));
    expect(api.listQueries.at(-1)).toContain(`cursor=${encodeURIComponent(api.cursors[0])}`);
    expect(
      within(screen.getByTestId('screen-performance-videos')).queryByRole('button', { name: '더 보기' }),
    ).not.toBeInTheDocument();
  });

  it('더 불러오지 못하면 지금까지 본 목록은 두고 "다시 불러오기"를 보여 준다', async () => {
    await openVideos({ video: { videos: many } });
    await screen.findByText('연습 25');
    server.use(
      http.get('/api/performances/3/practice-videos', () => HttpResponse.json({ code: 'X' }, { status: 500 })),
    );
    fireEvent.click(within(screen.getByTestId('screen-performance-videos')).getByRole('button', { name: '더 보기' }));
    expect(await screen.findByRole('button', { name: '다시 불러오기' })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /^연습 / })).toHaveLength(20);
  });
});

describe('기간으로 찾기', () => {
  async function applyRange(from: string, to: string) {
    fireEvent.click(await screen.findByRole('button', { name: '기간으로 찾기' }));
    const sheet = await screen.findByRole('dialog', { name: '기간으로 찾기' });
    fireEvent.change(within(sheet).getByLabelText('시작일'), { target: { value: from } });
    fireEvent.change(within(sheet).getByLabelText('종료일'), { target: { value: to } });
    fireEvent.click(within(sheet).getByRole('button', { name: '찾기' }));
    return sheet;
  }

  it('시트의 시작일과 종료일로 찾으면 처음부터(커서 없이) from, to를 붙여 다시 불러오고, 칩과 지우기 버튼이 생긴다', async () => {
    const { api } = await openVideos();
    await dayGroup(/11월 26일/);
    await applyRange('2026-11-25', '2026-11-25');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '기간으로 찾기' })).not.toBeInTheDocument());
    await waitFor(() => expect(api.listQueries.at(-1)).toBe('?from=2026-11-25&to=2026-11-25'));
    expect(await screen.findByText('11월 25일 ~ 11월 25일')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('region', { name: /11월 26일/ })).not.toBeInTheDocument());
    expect(screen.getByRole('region', { name: /11월 25일/ })).toBeInTheDocument();
  });

  it('칩의 지우기 버튼을 누르면 기간 없이 처음부터 다시 불러온다', async () => {
    const { api } = await openVideos();
    await dayGroup(/11월 26일/);
    await applyRange('2026-11-25', '2026-11-25');
    await screen.findByText('11월 25일 ~ 11월 25일');
    fireEvent.click(screen.getByRole('button', { name: '기간 지우기' }));
    await waitFor(() => expect(api.listQueries.at(-1)).toBe(''));
    expect(await screen.findByRole('region', { name: /11월 26일/ })).toBeInTheDocument();
    expect(screen.queryByText('11월 25일 ~ 11월 25일')).not.toBeInTheDocument();
  });

  it('시작일이 종료일보다 늦으면 시트 안에서 알리고 보내지 않는다', async () => {
    const { api } = await openVideos();
    await dayGroup(/11월 26일/);
    const before = api.listQueries.length;
    const sheet = await applyRange('2026-11-30', '2026-11-01');
    expect(await within(sheet).findByText('시작일이 종료일보다 늦어요')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: '기간으로 찾기' })).toBeInTheDocument();
    expect(api.listQueries).toHaveLength(before);
  });

  it('그 기간에 영상이 없으면 "이 기간에 올린 영상이 없어요"와 글자 버튼 "기간 지우기"를 보여 준다', async () => {
    await openVideos();
    await dayGroup(/11월 26일/);
    await applyRange('2026-10-01', '2026-10-02');
    expect(await screen.findByRole('heading', { name: '이 기간에 올린 영상이 없어요' })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: '기간 지우기' }).length).toBeGreaterThan(0);
  });
});

describe('올리는 중 묶음(내가 올리는 영상)', () => {
  it('다른 기기에서 올리는 중인 영상은 맨 위 "올리는 중" 묶음에 칩 "업로드 중"(진행률 없음)과 "올리기 취소"로 보인다', async () => {
    await openVideos({ video: { videos: [VIDEO_40, VIDEO_31] } });
    const uploading = await dayGroup(/올리는 중/);
    expect(within(uploading).getByText('Hype Boy 후렴')).toBeInTheDocument();
    expect(within(uploading).getByText('업로드 중')).toHaveAttribute('data-tone', 'neutral');
    expect(within(uploading).queryByText(/%/)).not.toBeInTheDocument();
    expect(within(uploading).queryByRole('link')).not.toBeInTheDocument();
    expect(within(uploading).getByRole('button', { name: '올리기 취소' })).toBeInTheDocument();
    const day = await dayGroup(/11월 26일/);
    expect(uploading.compareDocumentPosition(day) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('"올리기 취소"는 확인 대화상자를 거쳐 삭제 API를 부르고 목록에서 뺀다', async () => {
    const { api } = await openVideos({ video: { videos: [VIDEO_40, VIDEO_31] } });
    const uploading = await dayGroup(/올리는 중/);
    fireEvent.click(within(uploading).getByRole('button', { name: '올리기 취소' }));
    const dialog = await screen.findByRole('alertdialog', { name: '올리기를 취소할까요?' });
    expect(api.calls).toEqual([]);
    fireEvent.click(within(dialog).getByRole('button', { name: '올리기 취소' }));
    await waitFor(() => expect(api.calls).toEqual(['DELETE /api/practice-videos/40']));
    await waitFor(() => expect(screen.queryByRole('region', { name: /올리는 중/ })).not.toBeInTheDocument());
  });

  it('이 기기에서 올리는 중이면 칩 "업로드 중 42%", 진행 막대(진행률 값), 안내 한 줄을 보여 준다', async () => {
    const { api } = await openVideos({ video: { videos: [VIDEO_31] } });
    await dayGroup(/11월 26일/);
    await act(async () => {
      await startUpload(new QueryClient(), {
        teamId: 7,
        performanceId: 3,
        songId: 12,
        songName: 'Hype Boy (Remix)',
        title: 'Hype Boy 후렴',
        description: '',
        file: new File(['x'], 'a.mp4', { type: 'video/mp4' }),
      });
      FakeXhr.last.progress(42, 100);
    });
    expect(api.calls).toContain('POST /api/performances/3/practice-videos');
    const uploading = await dayGroup(/올리는 중/);
    expect(within(uploading).getByText('Hype Boy 후렴')).toBeInTheDocument();
    expect(within(uploading).getByText('업로드 중')).toBeInTheDocument();
    expect(within(uploading).getByText('42%')).toBeInTheDocument();
    const bar = within(uploading).getByRole('progressbar');
    expect(bar).toHaveAttribute('aria-valuenow', '42');
    expect(
      within(uploading).getByText('올리는 동안 다른 앱으로 가거나 화면을 끄면 끊길 수 있어요'),
    ).toBeInTheDocument();
  });

  it('이 기기가 올리는 영상이 서버 목록에도 업로드 중으로 오면 한 번만 보인다', async () => {
    await openVideos({ video: { videos: [VIDEO_31] } });
    await dayGroup(/11월 26일/);
    await act(async () => {
      await startUpload(new QueryClient(), {
        teamId: 7,
        performanceId: 3,
        songId: 12,
        songName: 'Hype Boy (Remix)',
        title: '같은 영상',
        description: '',
        file: new File(['x'], 'a.mp4', { type: 'video/mp4' }),
      });
    });
    const uploading = await dayGroup(/올리는 중/);
    await screen.findByText('같은 영상');
    expect(within(uploading).getAllByText('같은 영상')).toHaveLength(1);
    expect(screen.getAllByText('같은 영상')).toHaveLength(1);
  });

  it('다른 공연의 업로드는 이 공연의 영상 탭에 보이지 않는다', async () => {
    await openVideos({ video: { videos: [VIDEO_31] } });
    await dayGroup(/11월 26일/);
    act(() => useUploads.setState({ uploads: [failedEntry({ performanceId: 4, title: '다른 공연 영상' })] }));
    expect(screen.queryByText('다른 공연 영상')).not.toBeInTheDocument();
  });
});

describe('실패한 업로드 세 가지', () => {
  async function openFailed(patch: Partial<UploadEntry>) {
    const opened = await openVideos({ video: { videos: [{ ...VIDEO_40, id: 50 }, VIDEO_31] } });
    await dayGroup(/11월 26일/);
    act(() => useUploads.setState({ uploads: [failedEntry(patch)] }));
    const group = await dayGroup(/올리는 중/);
    return { ...opened, group };
  }

  it('① 보내기 실패: 칩 "업로드 실패"(오류 짝), "파일을 올리지 못했어요", "다시 올리기"', async () => {
    const { group } = await openFailed({ failure: 'send' });
    expect(within(group).getByText('업로드 실패')).toHaveAttribute('data-tone', 'danger');
    expect(within(group).getByText('파일을 올리지 못했어요')).toBeInTheDocument();
    expect(within(group).getByRole('button', { name: '다시 올리기' })).toHaveAttribute('data-variant', 'secondary');
    expect(
      within(group).queryByText('올리는 동안 다른 앱으로 가거나 화면을 끄면 끊길 수 있어요'),
    ).not.toBeInTheDocument();
  });

  it('① "다시 올리기": 파일이 이 기기에 남아 있으면 같은 파일로 새 업로드를 바로 시작한다', async () => {
    const { group, api } = await openFailed({ failure: 'send' });
    fireEvent.click(within(group).getByRole('button', { name: '다시 올리기' }));
    await waitFor(() => expect(FakeXhr.instances).toHaveLength(1));
    expect(api.calls).toEqual(['DELETE /api/practice-videos/50', 'POST /api/performances/3/practice-videos']);
    expect(useUploads.getState().uploads[0]).toMatchObject({ phase: 'sending', failure: null });
  });

  it('① "다시 올리기": 파일이 없으면(앱을 다시 연 뒤) 곡, 제목, 설명을 채운 올리기 화면이 열린다', async () => {
    const { group, api, router } = await openFailed({ failure: 'send', file: null });
    fireEvent.click(within(group).getByRole('button', { name: '다시 올리기' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/teams/7/performances/3/videos/new'));
    expect(await screen.findByRole('textbox', { name: '제목' })).toHaveValue('Hype Boy 후렴');
    expect(screen.getByRole('textbox', { name: '설명' })).toHaveValue('0:40부터');
    expect(screen.getByRole('combobox', { name: '곡' })).toHaveTextContent('Hype Boy (Remix)');
    expect(screen.getByRole('button', { name: '영상 고르기' })).toBeInTheDocument();
    expect(api.calls).toContain('DELETE /api/practice-videos/50');
  });

  it('② 완료 호출 실패: "파일은 올라갔어요. 확인만 다시 하면 돼요"와 "다시 시도". 누르면 파일을 다시 보내지 않고 완료만 부른다', async () => {
    const { group, api } = await openFailed({ failure: 'complete' });
    expect(within(group).getByText('업로드 실패')).toHaveAttribute('data-tone', 'danger');
    expect(within(group).getByText('파일은 올라갔어요. 확인만 다시 하면 돼요')).toBeInTheDocument();
    expect(within(group).queryByRole('button', { name: '다시 올리기' })).not.toBeInTheDocument();
    fireEvent.click(within(group).getByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(api.calls).toEqual(['POST /api/practice-videos/50/upload-completion']));
    expect(FakeXhr.instances).toHaveLength(0);
  });

  it('③ 기한 지남: "올리는 시간이 지났어요. 처음부터 다시 올려 주세요"와 "다시 올리기"(다시 시도는 없다)', async () => {
    const { group } = await openFailed({ failure: 'expired' });
    expect(within(group).getByText('올리는 시간이 지났어요. 처음부터 다시 올려 주세요')).toBeInTheDocument();
    expect(within(group).getByRole('button', { name: '다시 올리기' })).toBeInTheDocument();
    expect(within(group).queryByRole('button', { name: '다시 시도' })).not.toBeInTheDocument();
  });

  it('③ 올린 파일이 달라서 실패하면 "올린 파일이 달라요. 처음부터 다시 올려 주세요"', async () => {
    const { group } = await openFailed({ failure: 'mismatch' });
    expect(within(group).getByText('올린 파일이 달라요. 처음부터 다시 올려 주세요')).toBeInTheDocument();
    expect(within(group).getByRole('button', { name: '다시 올리기' })).toBeInTheDocument();
  });

  it('디렉터 지정이 해제되면 "이 공연의 디렉터가 아니라 올릴 수 없어요"와 글자 버튼 "지우기"뿐이다', async () => {
    const { group, api } = await openFailed({ failure: 'not-director' });
    expect(within(group).getByText('이 공연의 디렉터가 아니라 올릴 수 없어요')).toBeInTheDocument();
    expect(within(group).queryByRole('button', { name: '다시 올리기' })).not.toBeInTheDocument();
    fireEvent.click(within(group).getByRole('button', { name: '지우기' }));
    await waitFor(() => expect(api.calls).toEqual(['DELETE /api/practice-videos/50']));
    await waitFor(() => expect(screen.queryByRole('region', { name: /올리는 중/ })).not.toBeInTheDocument());
  });
});

describe('상태 화면', () => {
  it('영상이 없으면 디렉터에게 "첫 연습 영상을 올려 보세요"와 아래 고정 "영상 올리기"', async () => {
    await openVideos({ video: { videos: [] } });
    expect(await screen.findByRole('heading', { name: '첫 연습 영상을 올려 보세요' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '영상 올리기' })).toBeInTheDocument();
  });

  it('영상이 없으면 팀원에게 "디렉터가 영상을 올리면 여기에 보여요"만 보여 준다', async () => {
    await openVideos({ video: { videos: [] }, performance: { performanceRole: 'MEMBER' } });
    expect(await screen.findByRole('heading', { name: '디렉터가 영상을 올리면 여기에 보여요' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '영상 올리기' })).not.toBeInTheDocument();
  });

  it('처음 불러오는 동안 뼈대 화면(상태 "불러오는 중")을 보여 준다', async () => {
    server.use(refreshOk);
    performanceServer();
    videoServer();
    server.use(
      http.get('/api/performances/3/practice-videos', async () => {
        await new Promise((resolve) => setTimeout(resolve, 800));
        return HttpResponse.json({ items: [], nextCursor: null });
      }),
    );
    vi.useRealTimers();
    openApp('/teams/7/performances/3/videos');
    expect((await screen.findAllByRole('status', { name: '불러오는 중' })).length).toBeGreaterThan(0);
  });

  it('불러오지 못하면 "불러오지 못했어요"와 "다시 불러오기"를 보여 주고, 누르면 채운다', async () => {
    const { api } = await openVideos({
      video: { listResponse: () => HttpResponse.json({ code: 'X' }, { status: 500 }) },
    });
    expect(await screen.findByRole('heading', { name: '불러오지 못했어요' })).toBeInTheDocument();
    expect(api.listQueries.length).toBeGreaterThan(0);
    server.use(
      http.get('/api/performances/3/practice-videos', () => HttpResponse.json({ items: [VIDEO_28], nextCursor: null })),
    );
    fireEvent.click(screen.getByRole('button', { name: '다시 불러오기' }));
    expect(await screen.findByText(VIDEO_28.title)).toBeInTheDocument();
  });
});
