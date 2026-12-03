import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openApp, refreshOk } from '../test/openApp';
import { performanceServer } from '../test/performanceApi';
import { server } from '../test/server';
import { videoServer, VIEWS, type ViewsBody } from '../test/videoApi';

// 08_PracticeVideo_spec.md 화면 섹션의 "시청 현황", 상태별 화면의 시청 현황 행. API: 영상 상세(제목), 시청 현황
// 기본 응답: 대상 4명 중 3명이 봄. 안 본 사람은 이서연(26기) 1명

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-27T05:00:00Z'));
});
afterEach(() => vi.useRealTimers());

async function openViews(views?: Partial<ViewsBody>, id = 29) {
  server.use(refreshOk);
  performanceServer();
  const api = videoServer({
    viewsResponse: views ? () => HttpResponse.json({ ...VIEWS, ...views }) : undefined,
  });
  const app = openApp(`/teams/7/videos/${id}/views`);
  await screen.findByRole('heading', { level: 1, name: '시청 현황' });
  return { ...app, api };
}

describe('요약', () => {
  it('영상 제목, "4명 중 3명이 봤어요", 본 비율(75%) 진행 막대를 보여 준다', async () => {
    await openViews();
    expect(screen.getByTestId('screen-video-views')).toBeInTheDocument();
    expect(await screen.findByText('Hype Boy 1절 정면')).toBeInTheDocument();
    expect(await screen.findByText('4명 중 3명이 봤어요')).toBeInTheDocument();
    const bar = screen.getByRole('progressbar', { name: '시청률' });
    expect(bar).toHaveAttribute('aria-valuenow', '75');
  });
});

describe('안 본 사람과 본 사람', () => {
  it('안 본 사람이 위, 본 사람이 아래다. 머리글에 인원수가 붙는다', async () => {
    await openViews();
    const not = await screen.findByRole('region', { name: /안 본 사람/ });
    const seen = screen.getByRole('region', { name: /본 사람 3/ });
    expect(not).toHaveTextContent('안 본 사람 1');
    expect(not.compareDocumentPosition(seen) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('행은 "기수 이름"이다. 기수가 없으면 이름만 보인다', async () => {
    await openViews();
    const not = await screen.findByRole('region', { name: /안 본 사람/ });
    expect(within(not).getByText('26기 이서연')).toBeInTheDocument();
    const seen = screen.getByRole('region', { name: /본 사람 3/ });
    expect(within(seen).getByText('25기 김지수')).toBeInTheDocument();
    expect(within(seen).getByText('최민수')).toBeInTheDocument();
    expect(within(seen).getByText('24기 한유진')).toBeInTheDocument();
  });

  it('본 사람은 먼저 본 순서로 나오고, 본 시각이 지난 시각(방금, N시간 전, 어제, 날짜)으로 붙는다', async () => {
    await openViews({
      viewed: [
        { accountId: 51, name: '김지수', generation: 25, viewedAt: '2026-11-27T04:59:40Z' },
        { accountId: 52, name: '최민수', generation: null, viewedAt: '2026-11-27T02:00:00Z' },
        { accountId: 53, name: '한유진', generation: 24, viewedAt: '2026-11-26T11:00:00Z' },
        { accountId: 54, name: '오세훈', generation: 24, viewedAt: '2026-11-20T11:00:00Z' },
      ],
      viewedCount: 4,
    });
    const seen = await screen.findByRole('region', { name: /본 사람 4/ });
    const rows = within(seen).getAllByRole('listitem');
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining('25기 김지수'),
      expect.stringContaining('최민수'),
      expect.stringContaining('24기 한유진'),
      expect.stringContaining('24기 오세훈'),
    ]);
    expect(rows[0]).toHaveTextContent('방금');
    expect(rows[1]).toHaveTextContent('3시간 전');
    expect(rows[2]).toHaveTextContent('어제');
    expect(rows[3]).toHaveTextContent('11월 20일');
  });

  it('안 본 사람 행에는 본 시각이 없다', async () => {
    await openViews();
    const not = await screen.findByRole('region', { name: /안 본 사람/ });
    expect(within(not).getByText('26기 이서연').closest('li')).not.toHaveTextContent(/전|방금|어제/);
  });

  it('안 본 사람이 0명이면 그 머리글과 묶음을 두지 않는다', async () => {
    await openViews({
      notViewed: [],
      viewedCount: 4,
      viewed: [...VIEWS.viewed, { accountId: 60, name: '이서연', generation: 26, viewedAt: '2026-11-27T01:00:00Z' }],
    });
    await screen.findByRole('region', { name: /본 사람 4/ });
    expect(screen.queryByRole('region', { name: /안 본 사람/ })).not.toBeInTheDocument();
    expect(screen.getByText('4명 중 4명이 봤어요')).toBeInTheDocument();
  });

  it('본 사람이 0명이면 그 머리글과 묶음을 두지 않는다', async () => {
    await openViews({
      targetCount: 1,
      viewedCount: 0,
      viewed: [],
      notViewed: [{ accountId: 60, name: '이서연', generation: 26 }],
    });
    await screen.findByRole('region', { name: /안 본 사람/ });
    expect(screen.queryByRole('region', { name: /^본 사람/ })).not.toBeInTheDocument();
    expect(screen.getByText('1명 중 0명이 봤어요')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: '시청률' })).toHaveAttribute('aria-valuenow', '0');
  });
});

describe('상태 화면', () => {
  it('처음 불러오는 동안 뼈대 화면(상태 "불러오는 중")을 보여 준다', async () => {
    vi.useRealTimers();
    server.use(refreshOk);
    performanceServer();
    videoServer({ viewsResponse: () => new Promise<Response>(() => {}) as unknown as Response });
    openApp('/teams/7/videos/29/views');
    expect(await screen.findByRole('status', { name: /불러오는 중/ }, { timeout: 3_000 })).toBeInTheDocument();
  });

  it('올린 사람이 아니면(403) "올린 사람만 볼 수 있어요"와 "영상 목록으로"를 보여 준다', async () => {
    vi.useRealTimers();
    server.use(refreshOk);
    performanceServer();
    videoServer({ viewsResponse: () => HttpResponse.json({ code: 'NOT_PRACTICE_VIDEO_UPLOADER' }, { status: 403 }) });
    openApp('/teams/7/videos/31/views');
    expect(await screen.findByText('올린 사람만 볼 수 있어요')).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: '영상 목록으로' })).toBeInTheDocument();
  });

  it('영상이 없거나 볼 수 없으면(404) "찾을 수 없는 영상이에요"를 보여 준다', async () => {
    vi.useRealTimers();
    server.use(refreshOk);
    performanceServer();
    videoServer({ viewsResponse: () => HttpResponse.json({ code: 'PRACTICE_VIDEO_NOT_FOUND' }, { status: 404 }) });
    openApp('/teams/7/videos/29/views');
    expect(await screen.findByRole('heading', { name: '찾을 수 없는 영상이에요' })).toBeInTheDocument();
  });

  it('불러오지 못하면 "불러오지 못했어요"와 "다시 불러오기"를 보여 주고, 누르면 채운다', async () => {
    vi.useRealTimers();
    server.use(refreshOk);
    performanceServer();
    videoServer();
    let failing = true;
    server.use(
      http.get('/api/practice-videos/29/views', () =>
        failing ? HttpResponse.json({ code: 'X' }, { status: 500 }) : HttpResponse.json(VIEWS),
      ),
    );
    openApp('/teams/7/videos/29/views');
    const retry = await screen.findByRole('button', { name: '다시 불러오기' });
    failing = false;
    fireEvent.click(retry);
    expect(await screen.findByText('4명 중 3명이 봤어요')).toBeInTheDocument();
  });

  it('뒤로 버튼은 앞 화면이 없으면 영상 상세로 간다', async () => {
    vi.useRealTimers();
    const { router } = await openViews();
    fireEvent.click(screen.getByRole('button', { name: '뒤로' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/teams/7/videos/29'));
  });
});
