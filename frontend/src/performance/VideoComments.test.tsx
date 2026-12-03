import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeMedia } from '../test/fakeMedia';
import { threadAt, THREADS } from '../test/videoApi';
import { loadVideo, openVideoDetail } from '../test/videoDetailPage';

// 08_PracticeVideo_spec.md 화면 섹션의 "영상 상세 (휴대폰)"의 코멘트 목록, "스레드 동작", "상태별 화면". DESIGN.md 6번 "코멘트 스레드"
// 기본 코멘트(THREADS): 8초 스레드(김서연, 1시간 전)와 42초 스레드(정하늘의 질문, 박준하의 답)

beforeEach(() => {
  FakeMedia.install();
  // 기준 시각: 한국 시간 11월 27일 14:00
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-27T05:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
  FakeMedia.restore();
});

const area = () => screen.getByTestId('video-comments');
const allThreads = () => within(area()).getAllByTestId('thread');
const threadAt42 = () => allThreads().find((node) => node.dataset.position === '42')!;
const threadAt8 = () => allThreads().find((node) => node.dataset.position === '8')!;
const toggleOf = (thread: HTMLElement) => within(thread).getByTestId('thread-toggle');

async function openWithThreads(options: Parameters<typeof openVideoDetail>[0] = {}) {
  const opened = await openVideoDetail(options);
  await within(area()).findAllByTestId('thread');
  return opened;
}

describe('목록', () => {
  it('머리글 "코멘트 N"(모든 스레드의 코멘트 수 합)과 스레드가 시점 순으로 있다', async () => {
    await openWithThreads();
    expect(within(area()).getByRole('heading', { level: 2, name: '코멘트 3' })).toBeInTheDocument();
    expect(allThreads().map((node) => node.dataset.position)).toEqual(['8', '42']);
  });

  it('서버가 준 순서를 그대로 보여 준다(같은 시점이면 만든 순서)', async () => {
    await openWithThreads({
      threads: [threadAt(510, 10, '먼저 만든 것'), threadAt(511, 10, '나중에 만든 것'), threadAt(512, 30)],
    });
    expect(allThreads().map((node) => within(node).getByTestId('thread-preview').textContent)).toEqual([
      '먼저 만든 것',
      '나중에 만든 것',
      '30초 코멘트',
    ]);
  });

  it('접힌 스레드 행: 시점, "기수 이름 · 시각", 첫 코멘트, 답이 있으면 "답 N개"를 보여 준다', async () => {
    await openWithThreads();
    const first = threadAt8();
    expect(within(first).getByTestId('thread-time')).toHaveTextContent('0:08');
    expect(within(first).getByText('23기 김서연')).toBeInTheDocument();
    expect(within(first).getByText('· 1시간 전')).toBeInTheDocument();
    expect(within(first).getByText('시작 박자가 헷갈려요')).toBeInTheDocument();
    expect(within(first).queryByText(/^답 \d+개$/)).not.toBeInTheDocument();

    const second = threadAt42();
    expect(within(second).getByTestId('thread-time')).toHaveTextContent('0:42');
    expect(within(second).getByText('25기 정하늘')).toBeInTheDocument();
    expect(within(second).getByText('· 어제')).toBeInTheDocument();
    expect(within(second).getByText('여기 팔 각도가 어떻게 돼요?')).toBeInTheDocument();
    expect(within(second).getByText('답 1개')).toBeInTheDocument();
    // 접힌 동안에는 첫 코멘트만 보인다
    expect(within(second).queryByText('45도로 들어요 🙆')).not.toBeInTheDocument();
    expect(toggleOf(second)).toHaveAttribute('aria-expanded', 'false');
    expect(second).toHaveAttribute('data-expanded', 'false');
  });

  it('코멘트에는 수정이나 삭제 메뉴가 없다(1차)', async () => {
    await openWithThreads();
    fireEvent.click(toggleOf(threadAt42()));
    expect(within(area()).queryByRole('button', { name: /더 보기|수정|삭제/ })).not.toBeInTheDocument();
  });
});

describe('펼치기와 접기', () => {
  it('스레드를 누르면 영상이 그 시점으로 이동하고 펼쳐진다', async () => {
    const { video } = await openWithThreads();
    fireEvent.click(toggleOf(threadAt42()));
    expect(FakeMedia.currentTime(video)).toBe(42);
    expect(threadAt42()).toHaveAttribute('data-expanded', 'true');
    expect(toggleOf(threadAt42())).toHaveAttribute('aria-expanded', 'true');
  });

  it('펼친 스레드는 머리줄 "시점과 코멘트 N개", 코멘트마다 작성자와 시각과 본문, 맨 아래 "답하기"를 보여 준다', async () => {
    await openWithThreads();
    fireEvent.click(toggleOf(threadAt42()));
    const open = threadAt42();
    expect(within(open).getByTestId('thread-header')).toHaveTextContent('0:42');
    expect(within(open).getByTestId('thread-header')).toHaveTextContent('코멘트 2개');
    const items = within(open).getAllByTestId('comment');
    expect(items).toHaveLength(2);
    expect(within(items[0]).getByText('25기 정하늘')).toBeInTheDocument();
    expect(within(items[0]).getByText('여기 팔 각도가 어떻게 돼요?')).toBeInTheDocument();
    expect(items[0]).toHaveAttribute('data-reply', 'false');
    expect(within(items[1]).getByText('24기 박준하')).toBeInTheDocument();
    expect(within(items[1]).getByText('45도로 들어요 🙆')).toBeInTheDocument();
    // 두 번째부터는 답이라 들여 쓴다
    expect(items[1]).toHaveAttribute('data-reply', 'true');
    expect(within(open).getByRole('button', { name: '답하기' })).toBeInTheDocument();
  });

  it('한 번에 하나만 펼친다', async () => {
    await openWithThreads();
    fireEvent.click(toggleOf(threadAt8()));
    fireEvent.click(toggleOf(threadAt42()));
    expect(threadAt8()).toHaveAttribute('data-expanded', 'false');
    expect(threadAt42()).toHaveAttribute('data-expanded', 'true');
  });

  it('펼친 스레드의 머리줄을 다시 누르면 접기만 하고 시점은 옮기지 않는다', async () => {
    const { video } = await openWithThreads();
    fireEvent.click(toggleOf(threadAt42()));
    act(() => FakeMedia.timeUpdate(video, 10));
    fireEvent.click(within(threadAt42()).getByTestId('thread-header'));
    expect(threadAt42()).toHaveAttribute('data-expanded', 'false');
    expect(FakeMedia.currentTime(video)).toBe(10);
  });

  it('접은 스레드를 다시 누르면 다시 그 시점으로 가서 펼친다', async () => {
    const { video } = await openWithThreads();
    fireEvent.click(toggleOf(threadAt42()));
    fireEvent.click(within(threadAt42()).getByTestId('thread-header'));
    act(() => FakeMedia.timeUpdate(video, 10));
    fireEvent.click(toggleOf(threadAt42()));
    expect(FakeMedia.currentTime(video)).toBe(42);
    expect(threadAt42()).toHaveAttribute('data-expanded', 'true');
  });
});

describe('지금 재생 위치의 스레드 강조', () => {
  const highlighted = () => allThreads().filter((node) => node.dataset.highlight === 'true');

  it('재생 위치가 스레드 시점 이상이고 5초 미만일 때만 강조한다', async () => {
    const { video } = await openWithThreads();
    loadVideo(video);
    const check = (seconds: number) => act(() => FakeMedia.timeUpdate(video, seconds));
    check(41.9);
    expect(highlighted()).toHaveLength(0);
    check(42);
    expect(highlighted().map((node) => node.dataset.position)).toEqual(['42']);
    check(46.9);
    expect(highlighted().map((node) => node.dataset.position)).toEqual(['42']);
    check(47);
    expect(highlighted()).toHaveLength(0);
  });

  it('해당하는 스레드가 여럿이면 모두 강조한다', async () => {
    const { video } = await openWithThreads({ threads: [threadAt(1, 40), threadAt(2, 42), threadAt(3, 60)] });
    loadVideo(video);
    act(() => FakeMedia.timeUpdate(video, 44));
    expect(highlighted().map((node) => node.dataset.position)).toEqual(['40', '42']);
  });

  it('강조해도 목록이 저절로 스크롤되지 않는다', async () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    const { video } = await openWithThreads();
    loadVideo(video);
    act(() => FakeMedia.timeUpdate(video, 43));
    expect(highlighted()).toHaveLength(1);
    expect(scrollIntoView).not.toHaveBeenCalled();
  });
});

describe('상태 화면', () => {
  it('코멘트가 없으면 "아직 코멘트가 없어요"와 "헷갈리는 동작이 있으면 그 시점에 코멘트를 남겨 보세요"를 보여 준다', async () => {
    await openVideoDetail({ threads: [] });
    expect(await within(area()).findByRole('heading', { name: '아직 코멘트가 없어요' })).toBeInTheDocument();
    expect(within(area()).getByText('헷갈리는 동작이 있으면 그 시점에 코멘트를 남겨 보세요')).toBeInTheDocument();
    expect(within(area()).queryAllByTestId('thread')).toHaveLength(0);
  });

  it('코멘트 목록만 불러오지 못하면 "코멘트를 불러오지 못했어요"와 "다시 불러오기"를 보여 주고, 영상은 재생할 수 있다', async () => {
    let failing = true;
    const { video } = await openVideoDetail({
      threadsResponse: () => (failing ? HttpResponse.json({ code: 'X' }, { status: 500 }) : HttpResponse.json(THREADS)),
    });
    expect(await within(area()).findByRole('heading', { name: '코멘트를 불러오지 못했어요' })).toBeInTheDocument();
    // 영상 정보와 재생은 그대로다
    expect(screen.getByRole('heading', { level: 1, name: 'Supernova 후렴 정면' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '재생' }));
    expect(FakeMedia.playCount(video)).toBe(1);
    failing = false;
    fireEvent.click(within(area()).getByRole('button', { name: '다시 불러오기' }));
    expect(await within(area()).findAllByTestId('thread')).toHaveLength(2);
  });

  it('코멘트를 불러오는 동안 영상 정보는 기다리지 않고 보이며, 코멘트 자리는 뼈대 화면(상태 "불러오는 중")이다', async () => {
    vi.useRealTimers();
    FakeMedia.restore();
    FakeMedia.install();
    await openVideoDetail({ threadsResponse: () => new Promise<Response>(() => {}) as unknown as Response });
    expect(screen.getByRole('heading', { level: 1, name: 'Supernova 후렴 정면' })).toBeInTheDocument();
    expect(await within(area()).findByRole('status', { name: /불러오는 중/ }, { timeout: 3_000 })).toBeInTheDocument();
  });

  it('코멘트를 불러오지 못해도 시청 확인과 재생 수 기록은 그대로 된다', async () => {
    const { api } = await openVideoDetail({ threadsResponse: () => HttpResponse.json({ code: 'X' }, { status: 500 }) });
    await within(area()).findByRole('heading', { name: '코멘트를 불러오지 못했어요' });
    await waitFor(() => expect(api.calls).toContain('PUT /api/practice-videos/31/views/me'));
  });

  it('코멘트 목록은 영상 상세와 함께 한 번만 부른다', async () => {
    const { api } = await openWithThreads();
    expect(api.threadCalls).toBe(1);
  });
});
