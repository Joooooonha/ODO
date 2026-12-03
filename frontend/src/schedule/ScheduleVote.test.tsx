import { act, fireEvent, screen, within } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openApp, refreshOk } from '../test/openApp';
import {
  scheduleDetail,
  scheduleServer,
  type FakeScheduleDetail,
  type FakeVoteResult,
  type ScheduleServerOptions,
} from '../test/scheduleApi';
import { server } from '../test/server';

// 03_Schedule_spec.md 화면 섹션의 "투표", "상태별 화면"의 투표 줄. DESIGN.md 6번 "시점과 시각 표기"(투표 마감)
// 기준 시각: 한국 시간 11월 27일(금) 14:00, 마감은 5시간 뒤. 일정 상세를 연 뒤 시간(setTimeout)을 가짜로 바꿔 4초, 1초, 15초를 진행한다

const BASE = new Date('2026-11-27T05:00:00Z');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(BASE);
});
afterEach(() => {
  vi.useRealTimers();
});

async function openVote(patch: Partial<FakeScheduleDetail> = {}, options: ScheduleServerOptions = {}) {
  server.use(refreshOk);
  const api = scheduleServer({ detail: scheduleDetail(patch), ...options });
  const app = openApp('/teams/7/schedules/12');
  await screen.findByRole('region', { name: /참여 투표/ });
  // 여기서부터 시간을 가짜로 바꾼다(화면을 연 뒤라 앱의 다른 타이머는 이미 진짜로 걸려 있다)
  vi.useRealTimers();
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  vi.setSystemTime(BASE);
  return { ...app, api };
}

const section = () => screen.getByRole('region', { name: /참여 투표/ });
const yes = () => within(section()).getByRole('button', { name: '참여' });
const no = () => within(section()).getByRole('button', { name: '불참' });
const press = (button: HTMLElement) => fireEvent.click(button);
async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}
/** 투표를 누르고 접수 응답까지 받는다 */
async function vote(button: HTMLElement) {
  press(button);
  await advance(0);
}
const result = (status: FakeVoteResult['status'], reason?: FakeVoteResult['reason']): FakeVoteResult => ({
  status,
  reason,
});

describe('투표 묶음 구성', () => {
  it('첫 줄에 "참여 투표"와 오른쪽에 참여 인원(5/8명 참여), 둘째 줄에 마감 표기와 정원 안내를 둔다', async () => {
    await openVote();
    expect(within(section()).getByRole('heading', { name: '참여 투표' })).toBeInTheDocument();
    expect(within(section()).getByTestId('vote-count')).toHaveTextContent('5/8명 참여');
    expect(within(section()).getByTestId('vote-deadline')).toHaveTextContent('5시간 뒤 마감');
    expect(within(section()).getByTestId('vote-deadline')).toHaveAttribute('data-urgent', 'true');
    expect(within(section()).getByTestId('vote-capacity')).toHaveTextContent('먼저 투표한 8명까지');
  });

  it('정원이 없으면 "5명 참여"와 "인원 제한 없음"이다', async () => {
    await openVote({ capacity: null });
    expect(within(section()).getByTestId('vote-count')).toHaveTextContent('5명 참여');
    expect(within(section()).getByTestId('vote-capacity')).toHaveTextContent('인원 제한 없음');
  });

  it('선택 버튼 "참여", "불참"이 있고, 아직 투표하지 않았으면 둘 다 선택되지 않은 상태다', async () => {
    await openVote();
    expect(yes()).toHaveAttribute('aria-pressed', 'false');
    expect(no()).toHaveAttribute('aria-pressed', 'false');
  });

  it('지금 내 투표(myVote)가 선택된 상태로 보인다', async () => {
    await openVote({ myVote: 'YES' });
    expect(yes()).toHaveAttribute('aria-pressed', 'true');
    expect(no()).toHaveAttribute('aria-pressed', 'false');
  });

  it('불참으로 투표했으면 "불참"이 선택된 상태다', async () => {
    await openVote({ myVote: 'NO' });
    expect(no()).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('투표 보내기와 결과 기다리기', () => {
  it('"참여"를 누르면 { choice: "YES" }를 보내고, 버튼 아래에 스피너와 "확인하는 중"을 보여 주며, 선택 버튼은 눌리지 않는다', async () => {
    const { api } = await openVote();
    await vote(yes());
    expect(api.voteBodies).toEqual([{ choice: 'YES' }]);
    expect(within(section()).getByText('확인하는 중')).toBeInTheDocument();
    expect(within(section()).getByTestId('spinner')).toBeInTheDocument();
    expect(yes()).toBeDisabled();
    expect(no()).toBeDisabled();
  });

  it('"불참"을 누르면 { choice: "NO" }를 보낸다', async () => {
    const { api } = await openVote();
    await vote(no());
    expect(api.voteBodies).toEqual([{ choice: 'NO' }]);
  });

  it('지금 선택된 것을 다시 누르면 아무것도 보내지 않는다', async () => {
    const { api } = await openVote({ myVote: 'YES' });
    press(yes());
    await advance(10_000);
    expect(api.voteBodies).toHaveLength(0);
    expect(api.resultCalls).toBe(0);
  });

  it('접수 응답(202)을 받고 약 4초 뒤에 결과를 묻는다(그 전에는 묻지 않는다)', async () => {
    const { api } = await openVote();
    await vote(yes());
    await advance(3_900);
    expect(api.resultCalls).toBe(0);
    await advance(200);
    expect(api.resultCalls).toBe(1);
    expect(api.calls).toContain('GET /api/vote-requests/901');
  });

  it('아직 PENDING이면 1초마다 다시 묻는다', async () => {
    const { api } = await openVote();
    await vote(yes());
    await advance(4_100);
    expect(api.resultCalls).toBe(1);
    await advance(1_000);
    expect(api.resultCalls).toBe(2);
    await advance(1_000);
    expect(api.resultCalls).toBe(3);
    expect(within(section()).getByText('확인하는 중')).toBeInTheDocument();
  });

  it('15초가 지나도 결과가 없으면 "결과를 아직 받지 못했어요. 잠시 뒤 다시 확인해 주세요"와 "다시 불러오기"를 보여 주고 묻기를 멈춘다', async () => {
    const { api } = await openVote();
    await vote(yes());
    await advance(15_500);
    expect(within(section()).getByText('결과를 아직 받지 못했어요. 잠시 뒤 다시 확인해 주세요')).toBeInTheDocument();
    expect(within(section()).getByRole('button', { name: '다시 불러오기' })).toBeInTheDocument();
    const calls = api.resultCalls;
    await advance(5_000);
    expect(api.resultCalls).toBe(calls);
  });

  it('"다시 불러오기"를 누르면 결과를 다시 묻는다', async () => {
    const { api } = await openVote({}, { voteResults: [result('PENDING')] });
    await vote(yes());
    await advance(15_500);
    const before = api.resultCalls;
    press(within(section()).getByRole('button', { name: '다시 불러오기' }));
    await advance(0);
    expect(api.resultCalls).toBeGreaterThan(before);
  });
});

describe('결과별 안내', () => {
  async function finish(patch: Partial<FakeScheduleDetail>, finalResult: FakeVoteResult, button: 'yes' | 'no' = 'yes') {
    const opened = await openVote({}, { voteResults: [result('PENDING'), finalResult] });
    // 결과가 나온 뒤의 상세(서버가 반영한 값)
    Object.assign(opened.api.detail, patch);
    await vote(button === 'yes' ? yes() : no());
    await advance(5_200);
    return opened;
  }

  it('CONFIRMED(참여): "참여 확정" 칩(성공)과 "마감 전까지 바꿀 수 있어요", 상세를 다시 불러와 인원과 내 투표를 맞춘다', async () => {
    const { api } = await finish({ myVote: 'YES', confirmedCount: 6 }, result('CONFIRMED'));
    const chip = within(section()).getByTestId('vote-result-chip');
    expect(chip).toHaveTextContent('참여 확정');
    expect(chip).toHaveAttribute('data-tone', 'success');
    expect(within(section()).getByText('마감 전까지 바꿀 수 있어요')).toBeInTheDocument();
    expect(api.detailCalls).toBeGreaterThanOrEqual(2);
    expect(within(section()).getByTestId('vote-count')).toHaveTextContent('6/8명 참여');
    expect(yes()).toHaveAttribute('aria-pressed', 'true');
    expect(yes()).not.toBeDisabled();
  });

  it('CONFIRMED(불참): "불참" 칩(중립)과 "마감 전까지 바꿀 수 있어요"', async () => {
    await finish({ myVote: 'NO' }, result('CONFIRMED'), 'no');
    const chip = within(section()).getByTestId('vote-result-chip');
    expect(chip).toHaveTextContent('불참');
    expect(chip).toHaveAttribute('data-tone', 'neutral');
    expect(within(section()).getByText('마감 전까지 바꿀 수 있어요')).toBeInTheDocument();
  });

  it('FULL: "정원 마감" 칩(경고)과 "정원이 다 찼어요. 자리가 나면 다시 투표할 수 있어요", 다시 누를 수 있다', async () => {
    await finish({}, result('FULL'));
    const chip = within(section()).getByTestId('vote-result-chip');
    expect(chip).toHaveTextContent('정원 마감');
    expect(chip).toHaveAttribute('data-tone', 'warning');
    expect(within(section()).getByText('정원이 다 찼어요. 자리가 나면 다시 투표할 수 있어요')).toBeInTheDocument();
    expect(yes()).not.toBeDisabled();
  });

  it('INVALID VOTING_CLOSED: "투표 마감됨" 칩(경고)과 "마감이 지나 반영되지 않았어요"', async () => {
    await finish({}, result('INVALID', 'VOTING_CLOSED'));
    const chip = within(section()).getByTestId('vote-result-chip');
    expect(chip).toHaveTextContent('투표 마감됨');
    expect(chip).toHaveAttribute('data-tone', 'warning');
    expect(within(section()).getByText('마감이 지나 반영되지 않았어요')).toBeInTheDocument();
  });

  it('INVALID NOT_OPTIONAL_PARTICIPANT: "팀장이 내 참여 상태를 바꿔서 반영되지 않았어요"', async () => {
    await finish({}, result('INVALID', 'NOT_OPTIONAL_PARTICIPANT'));
    expect(within(section()).getByText('팀장이 내 참여 상태를 바꿔서 반영되지 않았어요')).toBeInTheDocument();
  });

  it('INVALID SCHEDULE_NOT_FOUND: "삭제된 일정이에요"', async () => {
    await finish({}, result('INVALID', 'SCHEDULE_NOT_FOUND'));
    expect(within(section()).getByText('삭제된 일정이에요')).toBeInTheDocument();
  });

  it('INVALID NOT_VOTING_SCHEDULE: 안내 문구 없이 상세를 다시 불러온다', async () => {
    const { api } = await finish({}, result('INVALID', 'NOT_VOTING_SCHEDULE'));
    expect(api.detailCalls).toBeGreaterThanOrEqual(2);
    expect(within(section()).queryByTestId('vote-result-chip')).not.toBeInTheDocument();
    expect(within(section()).queryByText('확인하는 중')).not.toBeInTheDocument();
  });

  it('결과를 받으면 첫 화면(["home"])과 일정 목록 데이터를 새로 읽도록 표시한다', async () => {
    server.use(refreshOk);
    const api = scheduleServer({ detail: scheduleDetail(), voteResults: [result('CONFIRMED')] });
    const { queryClient } = openApp('/teams/7/schedules/12');
    await screen.findByRole('region', { name: /참여 투표/ });
    queryClient.setQueryData(['home'], { nextSchedule: null, pendingVotes: [], unwatchedVideos: [] });
    vi.useRealTimers();
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    vi.setSystemTime(BASE);
    Object.assign(api.detail, { myVote: 'YES', confirmedCount: 6 });
    await vote(yes());
    await advance(4_200);
    expect(queryClient.getQueryState(['home'])?.isInvalidated).toBe(true);
  });
});

describe('보내기 실패', () => {
  it('접수가 실패하면(503) 버튼 아래에 공통 문구와 "다시 투표하기"를 보여 준다', async () => {
    await openVote({}, { voteResponse: () => HttpResponse.json({ code: 'SERVER_BUSY' }, { status: 503 }) });
    await vote(yes());
    expect(within(section()).getByRole('button', { name: '다시 투표하기' })).toBeInTheDocument();
    expect(within(section()).queryByText('확인하는 중')).not.toBeInTheDocument();
    expect(yes()).not.toBeDisabled();
  });

  it('"다시 투표하기"를 누르면 같은 선택을 다시 보낸다', async () => {
    let failing = true;
    const { api } = await openVote(
      {},
      { voteResponse: () => (failing ? HttpResponse.json({ code: 'SERVER_BUSY' }, { status: 503 }) : undefined) },
    );
    await vote(no());
    failing = false;
    expect(api.voteBodies).toEqual([{ choice: 'NO' }]);
    press(within(section()).getByRole('button', { name: '다시 투표하기' }));
    await advance(0);
    expect(api.voteBodies).toEqual([{ choice: 'NO' }, { choice: 'NO' }]);
  });
});

describe('마감 뒤', () => {
  it('선택 버튼을 두지 않고 "투표가 마감됐어요"와 내 결과를 보여 준다(참여)', async () => {
    await openVote({ votingClosed: true, myVote: 'YES' });
    expect(within(section()).queryByRole('button', { name: '참여' })).not.toBeInTheDocument();
    expect(within(section()).queryByRole('button', { name: '불참' })).not.toBeInTheDocument();
    expect(within(section()).getByText('투표가 마감됐어요')).toBeInTheDocument();
    expect(within(section()).getByTestId('vote-result')).toHaveTextContent('참여');
  });

  it.each([
    ['NO' as const, '불참'],
    [null, '투표하지 않았어요'],
  ])('내 투표가 %s이면 "%s"', async (myVote, text) => {
    await openVote({ votingClosed: true, myVote });
    expect(within(section()).getByTestId('vote-result')).toHaveTextContent(text);
  });
});
