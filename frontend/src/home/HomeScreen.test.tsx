import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  HOME,
  NEXT_SCHEDULE,
  PENDING_VOTES,
  UNWATCHED_VIDEOS,
  homeServer,
  type HomeData,
  type HomeServerOptions,
} from '../test/homeApi';
import { openApp, refreshOk, teamsOk } from '../test/openApp';
import { server } from '../test/server';
import { teamServer, PENDING_REQUEST } from '../test/teamApi';

// 01_Home_spec.md 화면 섹션의 "화면별 구성", "상태별 화면", "여러 팀". DESIGN.md 6번 "목록 행", "날짜 타일", "시점과 시각 표기"
// 기준 시각: 한국 시간 11월 27일(금) 14:00. 기본 응답(HOME)은 test/homeApi.ts에 있다

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-27T05:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

async function openHome(options: HomeServerOptions = {}) {
  server.use(refreshOk, teamsOk);
  const api = homeServer(options);
  const app = openApp('/');
  await screen.findByTestId('screen-home');
  return { ...app, api };
}

async function openLoadedHome(options: HomeServerOptions = {}) {
  const opened = await openHome(options);
  await waitFor(() => expect(screen.queryByRole('status', { name: /불러오는 중/ })).not.toBeInTheDocument());
  await screen.findByRole('heading', { name: '다음 일정' });
  return opened;
}

const nextSchedule = () => screen.getByTestId('next-schedule');
const todos = () => screen.getAllByTestId('todo');
const todoSection = () => screen.getByRole('region', { name: /아직 하지 않은 일/ });
const home = (patch: Partial<HomeData>): HomeData => ({ ...HOME, ...patch });

describe('다음 일정', () => {
  it('"다음 일정" 묶음에 일정 한 건이 있고, 누르면 그 팀의 일정 상세로 간다', async () => {
    await openLoadedHome();
    const section = screen.getByRole('region', { name: '다음 일정' });
    expect(within(section).getByTestId('next-schedule')).toBe(nextSchedule());
    expect(nextSchedule()).toHaveAttribute('href', '/teams/7/schedules/12');
  });

  it('왼쪽에 날짜 타일(11월 28일 토요일)이 있다', async () => {
    await openLoadedHome();
    const tile = within(nextSchedule()).getByTestId('date-tile');
    expect(tile.querySelector('[data-part="day"]')).toHaveTextContent('28');
    expect(within(nextSchedule()).getByText('11월 28일 토요일')).toBeInTheDocument();
  });

  it('팀 이름, 일정 제목, 시간 범위(날짜 없이), 장소 이름을 위에서부터 보여 준다', async () => {
    await openLoadedHome();
    const text = within(nextSchedule());
    expect(text.getByTestId('next-team')).toHaveTextContent('블랙홀');
    expect(text.getByTestId('next-title')).toHaveTextContent('정기 연습');
    expect(text.getByTestId('next-time')).toHaveTextContent('오후 7:00 ~ 9:00');
    expect(text.getByTestId('next-place')).toHaveTextContent('합정 A룸');
  });

  it('선택 참여자로 참여에 투표했으면 상태 칩 "참여", 필수 참여자는 "필수"다(둘 다 중립 색)', async () => {
    await openLoadedHome();
    const chip = within(nextSchedule()).getByTestId('next-status');
    expect(chip).toHaveTextContent('참여');
    expect(chip).toHaveAttribute('data-tone', 'neutral');
  });

  it('필수 참여자는 "필수"다', async () => {
    await openLoadedHome({
      home: home({ nextSchedule: { ...NEXT_SCHEDULE, myStatus: 'REQUIRED', myVote: null } }),
    });
    expect(within(nextSchedule()).getByTestId('next-status')).toHaveTextContent('필수');
    expect(within(nextSchedule()).getByTestId('next-status')).toHaveAttribute('data-tone', 'neutral');
  });

  it('장소가 없으면 "장소 미정"이다', async () => {
    await openLoadedHome({ home: home({ nextSchedule: { ...NEXT_SCHEDULE, practiceRoomName: null } }) });
    expect(within(nextSchedule()).getByTestId('next-place')).toHaveTextContent('장소 미정');
  });

  it('날짜가 바뀌는 일정은 시간 범위에 양쪽 날짜를 쓴다', async () => {
    await openLoadedHome({
      home: home({
        nextSchedule: { ...NEXT_SCHEDULE, startAt: '2026-11-28T13:00:00Z', endAt: '2026-11-28T17:00:00Z' },
      }),
    });
    expect(within(nextSchedule()).getByTestId('next-time')).toHaveTextContent(
      '11월 28일 (토) 오후 10:00 ~ 11월 29일 (일) 오전 2:00',
    );
  });

  it('다음 일정이 없으면 묶음 안에 "예정된 일정이 없어요"를 보여 주고 링크는 없다', async () => {
    await openLoadedHome({ home: home({ nextSchedule: null }) });
    const section = screen.getByRole('region', { name: '다음 일정' });
    expect(within(section).getByText('예정된 일정이 없어요')).toBeInTheDocument();
    expect(screen.queryByTestId('next-schedule')).not.toBeInTheDocument();
  });
});

describe('아직 하지 않은 일', () => {
  it('묶음 제목 "아직 하지 않은 일" 뒤에 개수(투표와 영상의 합)를 쓴다', async () => {
    await openLoadedHome();
    const heading = within(todoSection()).getByRole('heading', { name: /아직 하지 않은 일/ });
    expect(heading).toHaveTextContent('아직 하지 않은 일 4');
  });

  it('투표를 먼저(받은 순서 그대로), 그 뒤에 연습 영상을 받은 순서 그대로 둔다', async () => {
    await openLoadedHome();
    expect(todos().map((row) => row.dataset.kind)).toEqual(['vote', 'vote', 'video', 'video']);
    expect(todos().map((row) => within(row).getByTestId('todo-title').textContent)).toEqual([
      '주말 연습 참여 투표',
      '리허설 참여 투표',
      '1절 동선',
      '후렴 정면',
    ]);
  });

  it('행마다 종류 아이콘 원이 있다', async () => {
    await openLoadedHome();
    for (const row of todos()) expect(within(row).getByTestId('kind-icon')).toBeInTheDocument();
  });

  it('투표 행: 제목 "{일정 제목} 참여 투표", 둘째 줄에 팀 이름, 누르면 그 팀의 일정 상세로 간다', async () => {
    await openLoadedHome();
    const [first, second] = todos();
    expect(within(first!).getByTestId('todo-title')).toHaveTextContent('주말 연습 참여 투표');
    expect(within(first!).getByTestId('todo-description')).toHaveTextContent('블랙홀');
    expect(first!.closest('a')).toHaveAttribute('href', '/teams/7/schedules/15');
    expect(within(second!).getByTestId('todo-description')).toHaveTextContent('브레이킹 크루');
    expect(second!.closest('a')).toHaveAttribute('href', '/teams/9/schedules/21');
  });

  it('투표 행의 마감은 두 줄이다. 24시간 안이면 "5시간 뒤" 아래에 "마감"을 쓰고 경고색이다', async () => {
    await openLoadedHome();
    const deadline = within(todos()[0]!).getByTestId('deadline');
    expect(within(deadline).getByTestId('deadline-when')).toHaveTextContent('5시간 뒤');
    expect(within(deadline).getByTestId('deadline-label')).toHaveTextContent('마감');
    expect(deadline).toHaveAttribute('data-urgent', 'true');
  });

  it('24시간 넘게 남은 마감은 날짜와 시각 아래에 "마감"을 쓰고 경고색이 아니다', async () => {
    await openLoadedHome();
    const deadline = within(todos()[1]!).getByTestId('deadline');
    expect(within(deadline).getByTestId('deadline-when')).toHaveTextContent('11월 29일 (일) 오후 3:40');
    expect(within(deadline).getByTestId('deadline-label')).toHaveTextContent('마감');
    expect(deadline).toHaveAttribute('data-urgent', 'false');
  });

  it('영상 행: 보지 않음 점(화면 읽기 프로그램에는 "보지 않음"), 영상 제목, 둘째 줄 "팀 이름 · 공연 이름", 올린 시각', async () => {
    await openLoadedHome();
    const row = todos()[2]!;
    expect(within(row).getByTestId('unread-dot')).toBeInTheDocument();
    expect(within(row).getByText('보지 않음', { exact: false })).toHaveClass('sr-only');
    expect(within(row).getByTestId('todo-title')).toHaveTextContent('1절 동선');
    expect(within(row).getByTestId('todo-description')).toHaveTextContent('블랙홀 · 정기 공연');
    expect(within(row).getByTestId('todo-trailing')).toHaveTextContent('1시간 전');
  });

  it('영상 행은 그 팀의 영상 상세로 간다. 어제 올린 영상은 "어제"다', async () => {
    await openLoadedHome();
    expect(todos()[2]!.closest('a')).toHaveAttribute('href', '/teams/7/videos/31');
    expect(todos()[3]!.closest('a')).toHaveAttribute('href', '/teams/9/videos/40');
    expect(within(todos()[3]!).getByTestId('todo-trailing')).toHaveTextContent('어제');
  });

  it('투표 행에는 보지 않음 점이 없다', async () => {
    await openLoadedHome();
    expect(within(todos()[0]!).queryByTestId('unread-dot')).not.toBeInTheDocument();
  });

  it('투표만 있어도, 영상만 있어도 그것만 보여 주고 개수가 맞다', async () => {
    await openLoadedHome({ home: home({ unwatchedVideos: [] }) });
    expect(todos().map((row) => row.dataset.kind)).toEqual(['vote', 'vote']);
    expect(within(todoSection()).getByRole('heading', { name: /아직 하지 않은 일/ })).toHaveTextContent('2');
  });

  it('할 일이 없으면 개수를 숨기고 "할 일을 다 했어요"와 "새로 할 일이 생기면 여기에 보여요"를 보여 준다', async () => {
    await openLoadedHome({ home: home({ pendingVotes: [], unwatchedVideos: [] }) });
    const section = todoSection();
    expect(within(section).getByText('할 일을 다 했어요')).toBeInTheDocument();
    expect(within(section).getByText('새로 할 일이 생기면 여기에 보여요')).toBeInTheDocument();
    expect(within(section).getByRole('heading', { name: '아직 하지 않은 일' })).not.toHaveTextContent(/\d/);
    expect(screen.queryAllByTestId('todo')).toHaveLength(0);
  });

  it('일정도 할 일도 없으면 두 묶음 모두 빈 상태 문구를 보여 준다', async () => {
    await openLoadedHome({ home: { nextSchedule: null, pendingVotes: [], unwatchedVideos: [] } });
    expect(screen.getByText('예정된 일정이 없어요')).toBeInTheDocument();
    expect(screen.getByText('할 일을 다 했어요')).toBeInTheDocument();
  });
});

describe('남은 시간 표시', () => {
  it('열어 둔 동안 마감 표시가 바뀐다(5시간 뒤 → 50분 뒤 → 투표 마감됨)', async () => {
    vi.useRealTimers();
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(new Date('2026-11-27T05:00:00Z'));
    await openLoadedHome();
    const when = () => within(within(todos()[0]!).getByTestId('deadline')).getByTestId('deadline-when');
    expect(when()).toHaveTextContent('5시간 뒤');

    // 4시간 10분 뒤: 마감까지 50분
    await act(async () => {
      vi.advanceTimersByTime((4 * 60 + 10) * 60_000);
    });
    expect(when()).toHaveTextContent('50분 뒤');
    expect(within(todos()[0]!).getByTestId('deadline')).toHaveAttribute('data-urgent', 'true');

    // 마감 시각이 지나면 "투표 마감됨"(다시 불러오면 목록에서 빠진다)
    await act(async () => {
      vi.advanceTimersByTime(51 * 60_000);
    });
    expect(within(todos()[0]!).getByTestId('deadline')).toHaveTextContent('투표 마감됨');
  });
});

describe('불러오기', () => {
  it('화면에 들어올 때 GET /api/home을 한 번 부른다', async () => {
    const { api } = await openLoadedHome();
    expect(api.calls).toBe(1);
  });

  it('앱이 다시 앞으로 오면 새로 읽고, 달라진 내용으로 바꾼다(처리한 항목은 사라진다)', async () => {
    let data = HOME;
    const { api } = await openLoadedHome({ home: () => data });
    expect(todos()).toHaveLength(4);
    data = home({ pendingVotes: [PENDING_VOTES[1]!], unwatchedVideos: [UNWATCHED_VIDEOS[1]!] });
    window.dispatchEvent(new Event('visibilitychange'));
    await waitFor(() => expect(api.calls).toBe(2));
    await waitFor(() => expect(todos()).toHaveLength(2));
  });

  it('처음 불러오는 동안은 뼈대 화면(상태 "불러오는 중")이다', async () => {
    vi.useRealTimers();
    await openHome({ response: () => new Promise<Response>(() => {}) as unknown as Response });
    expect(await screen.findByRole('status', { name: /불러오는 중/ }, { timeout: 3_000 })).toBeInTheDocument();
  });

  it('불러오지 못하면 "불러오지 못했어요"와 "다시 불러오기"를 보여 주고, 누르면 다시 불러온다', async () => {
    let failing = true;
    const { api } = await openHome({
      response: () => (failing ? HttpResponse.json({ code: 'X' }, { status: 500 }) : HttpResponse.json(HOME)),
    });
    expect(await screen.findByRole('heading', { name: '불러오지 못했어요' })).toBeInTheDocument();
    failing = false;
    fireEvent.click(screen.getByRole('button', { name: '다시 불러오기' }));
    expect(await screen.findByRole('heading', { name: '다음 일정' })).toBeInTheDocument();
    expect(api.calls).toBe(2);
  });
});

describe('하단 내비게이션', () => {
  it('"홈"이 현재 화면으로 표시된다', async () => {
    await openLoadedHome();
    expect(within(screen.getByTestId('bottom-nav')).getByRole('link', { name: '홈' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });
});

describe('속한 팀이 없을 때', () => {
  async function openWithoutTeams(requests: Pick<NonNullable<Parameters<typeof teamServer>[0]>, 'requests'> = {}) {
    server.use(refreshOk);
    teamServer({ teams: [], ...requests });
    const api = homeServer();
    openApp('/');
    return api;
  }

  it('"아직 속한 팀이 없어요" 안내와 "팀 만들기" 버튼을 보여 주고, 첫 화면 API는 부르지 않는다', async () => {
    const api = await openWithoutTeams();
    expect(await screen.findByRole('heading', { name: '아직 속한 팀이 없어요' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '팀 만들기' })).toHaveAttribute('href', '/teams/new');
    expect(screen.queryByRole('heading', { name: '다음 일정' })).not.toBeInTheDocument();
    expect(api.calls).toBe(0);
  });

  it('대기 중인 입장 요청이 있으면 함께 보여 준다', async () => {
    await openWithoutTeams({ requests: [PENDING_REQUEST] });
    expect(await screen.findByText('브레이킹 크루')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '대기 중인 입장 요청' })).toBeInTheDocument();
  });
});
