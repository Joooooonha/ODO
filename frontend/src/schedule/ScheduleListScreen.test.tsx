import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeIntersection } from '../test/intersectionObserver';
import { openApp, refreshOk } from '../test/openApp';
import {
  manySchedules,
  scheduleItem,
  scheduleServer,
  type FakeScheduleItem,
  type ScheduleServerOptions,
} from '../test/scheduleApi';
import { server } from '../test/server';

// 03_Schedule_spec.md 화면 섹션의 "일정 목록", "상태별 화면". DESIGN.md 6번 "날짜 타일", "화면 안 탭", "배지와 점"
// 기준 시각: 한국 시간 11월 27일(금) 14:00

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-27T05:00:00Z'));
  FakeIntersection.install();
});
afterEach(() => {
  vi.useRealTimers();
});

async function openList(options: ScheduleServerOptions = {}) {
  server.use(refreshOk);
  const api = scheduleServer(options);
  const app = openApp('/teams/7/schedules');
  await screen.findByRole('heading', { level: 1, name: '일정' });
  return { ...app, api };
}

async function openLoaded(options: ScheduleServerOptions = {}) {
  const opened = await openList(options);
  await screen.findAllByTestId('schedule');
  return opened;
}

const items = () => screen.getAllByTestId('schedule');
const part = (row: HTMLElement, id: string) => within(row).getByTestId(id);
const tab = (name: string) => screen.getByRole('tab', { name });

describe('목록', () => {
  it('큰 제목 "일정"과 글자 버튼 "연습실"(연습실 목록으로)이 있다', async () => {
    await openLoaded();
    expect(screen.getByTestId('screen-schedules')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '연습실' })).toHaveAttribute('href', '/teams/7/practice-rooms');
  });

  it('일정 하나가 흰 묶음 하나이고, 묶음 전체가 그 일정의 상세로 가는 링크다(API 순서 그대로)', async () => {
    await openLoaded({ upcoming: [scheduleItem(12), scheduleItem(15, { title: '주말 연습' }), scheduleItem(9)] });
    expect(items().map((row) => row.dataset.id)).toEqual(['12', '15', '9']);
    for (const row of items()) {
      expect(row.closest('[data-tone="white"]')).not.toBeNull();
      expect(row.closest('a')).toHaveAttribute('href', `/teams/7/schedules/${row.dataset.id}`);
    }
  });

  it('왼쪽에 목록용 작은 날짜 타일(시작 날짜), 가운데에 제목과 "시간 범위 · 장소 이름"이 있다', async () => {
    await openLoaded();
    const row = items()[0]!;
    const tile = part(row, 'date-tile');
    expect(tile).toHaveAttribute('data-size', 'small');
    expect(tile.querySelector('[data-part="day"]')).toHaveTextContent('28');
    expect(within(row).getByText('11월 28일 토요일')).toBeInTheDocument();
    expect(part(row, 'schedule-title')).toHaveTextContent('정기 연습');
    expect(part(row, 'schedule-meta')).toHaveTextContent('오후 7:00 ~ 9:00 · 합정 A룸');
  });

  it('장소가 없으면 "장소 미정"이다', async () => {
    await openLoaded({ upcoming: [scheduleItem(12, { practiceRoomName: null })] });
    expect(part(items()[0]!, 'schedule-meta')).toHaveTextContent('오후 7:00 ~ 9:00 · 장소 미정');
  });

  it('날짜가 바뀌는 일정은 시간 범위에 양쪽 날짜를 쓴다', async () => {
    await openLoaded({
      upcoming: [scheduleItem(12, { startAt: '2026-11-28T13:00:00Z', endAt: '2026-11-28T17:00:00Z' })],
    });
    expect(part(items()[0]!, 'schedule-meta')).toHaveTextContent(
      '11월 28일 (토) 오후 10:00 ~ 11월 29일 (일) 오전 2:00 · 합정 A룸',
    );
  });
});

describe('투표 줄(셋째 줄)', () => {
  it('투표를 받고 마감 전이면 "마감 표기 · 참여 인원"을 둔다(정원이 있으면 5/8명 참여)', async () => {
    await openLoaded();
    const vote = part(items()[0]!, 'schedule-vote');
    expect(within(vote).getByTestId('schedule-deadline')).toHaveTextContent('5시간 뒤 마감');
    expect(vote).toHaveTextContent('5시간 뒤 마감 · 5/8명 참여');
  });

  it('24시간 안에 마감하면 경고색, 넘게 남으면 날짜와 시각이고 경고색이 아니다', async () => {
    await openLoaded({
      upcoming: [scheduleItem(12), scheduleItem(13, { voteDeadline: '2026-11-29T06:40:00Z' })],
    });
    expect(part(items()[0]!, 'schedule-deadline')).toHaveAttribute('data-urgent', 'true');
    const far = part(items()[1]!, 'schedule-deadline');
    expect(far).toHaveAttribute('data-urgent', 'false');
    expect(far).toHaveTextContent('11월 29일 (일) 오후 3:40 마감');
  });

  it('정원이 없으면 "5명 참여"다', async () => {
    await openLoaded({ upcoming: [scheduleItem(12, { capacity: null })] });
    expect(part(items()[0]!, 'schedule-vote')).toHaveTextContent('5시간 뒤 마감 · 5명 참여');
  });

  it('투표를 받지 않는 일정과 마감이 지난 일정에는 투표 줄이 없다', async () => {
    await openLoaded({
      upcoming: [
        scheduleItem(12, { votingEnabled: false, voteDeadline: null, capacity: null, myStatus: 'REQUIRED' }),
        scheduleItem(13, { voteDeadline: '2026-11-27T04:00:00Z' }),
      ],
    });
    for (const row of items()) expect(within(row).queryByTestId('schedule-vote')).not.toBeInTheDocument();
  });
});

describe('내 상태 칩', () => {
  const chipOf = (item: FakeScheduleItem) => async () => {
    await openLoaded({ upcoming: [item] });
    return part(items()[0]!, 'schedule-status');
  };

  it.each([
    ['필수 참여자', scheduleItem(12, { myStatus: 'REQUIRED' }), '필수', 'neutral'],
    ['제외된 사람', scheduleItem(12, { myStatus: 'EXCLUDED' }), '제외', 'neutral'],
    ['선택, 참여로 투표', scheduleItem(12, { myVote: 'YES' }), '참여', 'success'],
    ['선택, 불참으로 투표', scheduleItem(12, { myVote: 'NO' }), '불참', 'neutral'],
    ['선택, 마감 전 미투표', scheduleItem(12), '투표 전', 'neutral'],
    ['선택, 마감 뒤 미투표', scheduleItem(12, { voteDeadline: '2026-11-27T04:00:00Z' }), '투표 안 함', 'neutral'],
  ] as const)('%s → "%s"(%s)', async (_name, item, text, tone) => {
    const chip = await chipOf(item)();
    expect(chip).toHaveTextContent(text);
    expect(chip).toHaveAttribute('data-tone', tone);
  });
});

describe('예정과 완료 탭', () => {
  it('탭 "예정", "완료"가 있고(tablist) 처음은 "예정"이다. 처음에는 UPCOMING 첫 페이지(20개)를 부른다', async () => {
    const { api } = await openLoaded();
    expect(screen.getByRole('tablist')).toBeInTheDocument();
    expect(tab('예정')).toHaveAttribute('aria-selected', 'true');
    expect(tab('완료')).toHaveAttribute('aria-selected', 'false');
    expect(api.listCalls).toEqual([{ status: 'UPCOMING', page: 0, size: 20 }]);
  });

  it('"완료"를 누르면 DONE 첫 페이지를 불러와 보여 주고, 주소는 바뀌지 않는다', async () => {
    const { api, router } = await openLoaded({ done: [scheduleItem(7, { title: '지난 연습' })] });
    fireEvent.click(tab('완료'));
    await waitFor(() => expect(screen.getByText('지난 연습')).toBeInTheDocument());
    expect(api.listCalls.at(-1)).toEqual({ status: 'DONE', page: 0, size: 20 });
    expect(tab('완료')).toHaveAttribute('aria-selected', 'true');
    expect(router.state.location.pathname).toBe('/teams/7/schedules');
  });

  it('상세에 갔다 돌아오면 고르던 탭을 그대로 보여 준다', async () => {
    const { router } = await openLoaded({ done: [scheduleItem(7, { title: '지난 연습' })] });
    fireEvent.click(tab('완료'));
    await screen.findByText('지난 연습');
    await act(async () => {
      await router.navigate({ href: '/teams/7/schedules/12' });
    });
    await screen.findByRole('heading', { level: 1, name: '정기 연습' });
    act(() => router.history.back());
    await screen.findByRole('heading', { level: 1, name: '일정' });
    expect(tab('완료')).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByText('지난 연습')).toBeInTheDocument();
  });
});

describe('이어 붙이기', () => {
  it('목록 끝에 닿으면 다음 페이지(20개)를 이어 붙이고, 모두 받으면 더 부르지 않는다', async () => {
    const { api } = await openLoaded({ upcoming: manySchedules(45) });
    expect(items()).toHaveLength(20);
    act(() => FakeIntersection.reachEnd());
    await waitFor(() => expect(items()).toHaveLength(40));
    act(() => FakeIntersection.reachEnd());
    await waitFor(() => expect(items()).toHaveLength(45));
    expect(api.listCalls.map((call) => call.page)).toEqual([0, 1, 2]);
    act(() => FakeIntersection.reachEnd());
    expect(api.listCalls).toHaveLength(3);
  });

  it('다음 페이지를 불러오지 못하면 "더 불러오지 못했어요"와 "다시 불러오기"를 목록 아래에 보여 주고, 누르면 다시 부른다', async () => {
    let failing = true;
    await openLoaded({
      upcoming: manySchedules(45),
      listResponse: (call) =>
        call.page === 1 && failing ? HttpResponse.json({ code: 'X' }, { status: 500 }) : undefined,
    });
    act(() => FakeIntersection.reachEnd());
    expect(await screen.findByText('더 불러오지 못했어요')).toBeInTheDocument();
    expect(items()).toHaveLength(20);
    failing = false;
    fireEvent.click(screen.getByRole('button', { name: '다시 불러오기' }));
    await waitFor(() => expect(items()).toHaveLength(40));
  });
});

describe('일정 만들기 버튼', () => {
  it('팀장에게는 아래 고정 주요 버튼 "일정 만들기"가 보이고 일정 만들기 화면으로 간다', async () => {
    await openLoaded({ myRole: 'LEADER' });
    const action = await screen.findByTestId('bottom-action');
    expect(within(action).getByRole('link', { name: '일정 만들기' })).toHaveAttribute('href', '/teams/7/schedules/new');
  });

  it('팀원에게는 보이지 않는다', async () => {
    await openLoaded({ myRole: 'MEMBER' });
    expect(screen.queryByRole('link', { name: '일정 만들기' })).not.toBeInTheDocument();
  });
});

describe('상태 화면', () => {
  it('예정된 일정이 없으면 팀장에게 "다음 연습 일정을 만들어 보세요"와 "일정 만들기"', async () => {
    await openList({ myRole: 'LEADER', upcoming: [] });
    expect(await screen.findByRole('heading', { name: '다음 연습 일정을 만들어 보세요' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '일정 만들기' })).toBeInTheDocument();
  });

  it('예정된 일정이 없으면 팀원에게 "팀장이 일정을 만들면 여기에 보여요"를 보여 준다', async () => {
    await openList({ myRole: 'MEMBER', upcoming: [] });
    expect(await screen.findByRole('heading', { name: '팀장이 일정을 만들면 여기에 보여요' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '일정 만들기' })).not.toBeInTheDocument();
  });

  it('완료된 일정이 없으면 "끝난 일정이 아직 없어요"를 보여 준다', async () => {
    await openLoaded({ done: [] });
    fireEvent.click(tab('완료'));
    expect(await screen.findByRole('heading', { name: '끝난 일정이 아직 없어요' })).toBeInTheDocument();
  });

  it('처음 불러오는 동안은 뼈대 화면(상태 "불러오는 중")이다', async () => {
    vi.useRealTimers();
    server.use(refreshOk);
    scheduleServer({ listResponse: () => new Promise<Response>(() => {}) as unknown as Response });
    openApp('/teams/7/schedules');
    expect(await screen.findByRole('status', { name: /불러오는 중/ }, { timeout: 3_000 })).toBeInTheDocument();
  });

  it('불러오지 못하면 "불러오지 못했어요"와 "다시 불러오기"를 보여 주고, 누르면 다시 불러온다', async () => {
    let failing = true;
    await openList({ listResponse: () => (failing ? HttpResponse.json({ code: 'X' }, { status: 500 }) : undefined) });
    expect(await screen.findByRole('heading', { name: '불러오지 못했어요' })).toBeInTheDocument();
    failing = false;
    fireEvent.click(screen.getByRole('button', { name: '다시 불러오기' }));
    expect(await screen.findAllByTestId('schedule')).toHaveLength(1);
  });
});

describe('하단 내비게이션', () => {
  it('"일정"이 현재 화면으로 표시된다', async () => {
    await openLoaded();
    expect(within(screen.getByTestId('bottom-nav')).getByRole('link', { name: '일정' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });
});
