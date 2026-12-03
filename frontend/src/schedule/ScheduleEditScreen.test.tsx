import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openApp, refreshOk } from '../test/openApp';
import { performanceServer } from '../test/performanceApi';
import {
  ROOM,
  scheduleDetail,
  scheduleServer,
  scheduleWriteServer,
  type FakeScheduleDetail,
  type ScheduleWriteOptions,
} from '../test/scheduleApi';
import { field, openScheduleForm, pickTime, timeOf, type } from '../test/scheduleFormPage';
import { server } from '../test/server';

// 03_Schedule_spec.md 화면 섹션의 "일정 수정", "상태별 화면". 일정 만들기와 같은 화면에서 투표 여부와 필수 참여자를 뺀 것이다
// 기준 시각: 한국 시간 11월 27일(금) 14:00. 기본 일정(12번): 11월 28일(토) 오후 7:00 ~ 9:00, 합정 A룸, 투표 마감 11월 27일 오후 7:00, 정원 8

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-27T05:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

function openEdit(patch: Partial<FakeScheduleDetail> = {}, write: ScheduleWriteOptions = {}) {
  return openScheduleForm('/teams/7/schedules/12/edit', {
    schedule: { detail: scheduleDetail(patch) },
    write,
    ready: () => screen.findByRole('textbox', { name: '제목' }),
  });
}

const save = () => fireEvent.click(screen.getByRole('button', { name: '저장' }));

describe('화면', () => {
  it('상단 바의 뒤로와 제목 "일정 수정", 주요 버튼 "저장"이 있다', async () => {
    await openEdit();
    expect(screen.getByTestId('screen-schedule-edit')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '뒤로' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: '일정 수정' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '저장' })).toHaveAttribute('data-variant', 'primary');
  });

  it('지금 값이 채워져 있다(제목, 날짜, 시작, 연습 시간, 장소, 메모)', async () => {
    await openEdit();
    expect(screen.getByRole('textbox', { name: '제목' })).toHaveValue('정기 연습');
    expect(field('날짜')).toHaveValue('2026-11-28');
    expect(timeOf('시작')).toEqual(['19', '00']);
    expect(screen.getByRole('combobox', { name: '연습 시간' })).toHaveDisplayValue('2시간');
    expect(screen.getByRole('button', { name: /^장소/ })).toHaveTextContent('합정 A룸');
    expect(screen.getByRole('textbox', { name: '메모 (선택)' })).toHaveValue('물 챙기기');
    expect(screen.getByTestId('end-hint')).toHaveTextContent('오후 9:00에 끝나요');
  });

  it('"참여 투표 받기"와 필수 참여자 칸은 없고, 참여자 상태는 참여자 목록에서 바꾼다는 안내가 있다', async () => {
    await openEdit();
    expect(screen.queryByRole('switch', { name: '참여 투표 받기' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^필수 참여자/ })).not.toBeInTheDocument();
    // 공연 명단 불러오기는 필수 참여자 시트 안에 있어, 칸이 없으면 안내 문구와 버튼도 없다
    expect(screen.queryByText('공연 명단을 불러와 한 번에 고를 수 있어요')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '공연 명단 불러오기' })).not.toBeInTheDocument();
    expect(screen.getByText('참여자 상태는 참여자 목록에서 바꿀 수 있어요')).toBeInTheDocument();
  });

  it('투표 일정은 투표 마감과 투표로 받을 인원 칸에 지금 값이 채워져 있다', async () => {
    await openEdit();
    expect(field('투표 마감 날짜')).toHaveValue('2026-11-27');
    expect(timeOf('투표 마감 시각')).toEqual(['19', '00']);
    expect(screen.getByRole('textbox', { name: '투표로 받을 인원' })).toHaveValue('8');
  });

  it('정원이 없는 투표 일정은 인원 칸이 비어 있다', async () => {
    await openEdit({ capacity: null });
    expect(screen.getByRole('textbox', { name: '투표로 받을 인원' })).toHaveValue('');
  });

  it('투표 없는 일정에는 마감과 인원 칸이 없다', async () => {
    await openEdit({ votingEnabled: false, voteDeadline: null, capacity: null, myStatus: 'REQUIRED' });
    expect(screen.queryByLabelText('투표 마감 날짜')).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: '투표로 받을 인원' })).not.toBeInTheDocument();
  });

  it('투표가 마감됐으면 두 칸 대신 "투표가 마감되어 마감과 정원은 바꿀 수 없어요"를 보여 준다', async () => {
    await openEdit({ votingClosed: true });
    expect(screen.getByText('투표가 마감되어 마감과 정원은 바꿀 수 없어요')).toBeInTheDocument();
    expect(screen.queryByLabelText('투표 마감 날짜')).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: '투표로 받을 인원' })).not.toBeInTheDocument();
  });

  it('장소가 없는 일정은 장소 칸이 "고르기"다', async () => {
    await openEdit({ practiceRoom: null });
    expect(screen.getByRole('button', { name: /^장소/ })).toHaveTextContent('고르기');
  });
});

describe('저장', () => {
  it('고치지 않고 저장하면 지금 값을 모두 그대로 보낸다', async () => {
    const { write } = await openEdit();
    save();
    await waitFor(() => expect(write.updated).toHaveLength(1));
    expect(write.updated[0]).toEqual({
      title: '정기 연습',
      startAt: '2026-11-28T19:00:00+09:00',
      durationMinutes: 120,
      practiceRoomId: ROOM.id,
      memo: '물 챙기기',
      voteDeadline: '2026-11-27T19:00:00+09:00',
      capacity: 8,
    });
  });

  it('고친 값을 보낸다. 정원을 비우면 null, 메모를 비우면 null, 장소를 비우면 null이다', async () => {
    const { write } = await openEdit();
    type('제목', '주말 연습');
    fireEvent.change(screen.getByRole('combobox', { name: '연습 시간' }), { target: { value: '180' } });
    type('메모 (선택)', '');
    type('투표로 받을 인원', '');
    pickTime('시작', '20', '30');
    fireEvent.click(screen.getByRole('button', { name: /^장소/ }));
    fireEvent.click(
      await within(await screen.findByRole('dialog', { name: '장소 고르기' })).findByText('장소 없이 두기'),
    );
    await waitFor(() => expect(screen.getByRole('button', { name: /^장소/ })).toHaveTextContent('고르기'));
    save();
    await waitFor(() => expect(write.updated).toHaveLength(1));
    expect(write.updated[0]).toMatchObject({
      title: '주말 연습',
      startAt: '2026-11-28T20:30:00+09:00',
      durationMinutes: 180,
      practiceRoomId: null,
      memo: null,
      capacity: null,
    });
  });

  it('투표가 마감됐으면 마감과 정원을 저장된 값 그대로 보낸다(마감 뒤에도 다른 항목은 고칠 수 있다)', async () => {
    const { write } = await openEdit({ votingClosed: true });
    type('제목', '주말 연습');
    save();
    await waitFor(() => expect(write.updated).toHaveLength(1));
    expect(write.updated[0]).toMatchObject({
      title: '주말 연습',
      voteDeadline: '2026-11-27T19:00:00+09:00',
      capacity: 8,
    });
  });

  it('투표 없는 일정은 voteDeadline과 capacity가 null이다', async () => {
    const { write } = await openEdit({
      votingEnabled: false,
      voteDeadline: null,
      capacity: null,
      myStatus: 'REQUIRED',
    });
    save();
    await waitFor(() => expect(write.updated).toHaveLength(1));
    expect(write.updated[0]).toMatchObject({ voteDeadline: null, capacity: null });
  });

  it('저장하면 일정 상세로 돌아가고 토스트 "저장했어요"를 띄우며, 상세와 목록과 첫 화면을 새로 읽도록 표시한다', async () => {
    const { router, queryClient } = await openEdit();
    queryClient.setQueryData(['home'], { nextSchedule: null, pendingVotes: [], unwatchedVideos: [] });
    queryClient.setQueryData(['teams', 7, 'schedules', 'UPCOMING'], { pages: [], pageParams: [] });
    type('제목', '주말 연습');
    save();
    await waitFor(() => expect(router.state.location.pathname).toBe('/teams/7/schedules/12'));
    expect(await screen.findByText('저장했어요')).toBeInTheDocument();
    expect(queryClient.getQueryState(['home'])?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(['teams', 7, 'schedules', 'UPCOMING'])?.isInvalidated).toBe(true);
  });

  it('쓰던 내용이 있는데 뒤로 가려 하면 "쓰던 내용을 버릴까요?"를 묻는다', async () => {
    await openEdit();
    type('제목', '주말 연습');
    fireEvent.click(screen.getByRole('button', { name: '뒤로' }));
    expect(await screen.findByRole('alertdialog', { name: '쓰던 내용을 버릴까요?' })).toBeInTheDocument();
  });

  it('삭제된 연습실이 장소인 일정도 장소를 그대로 두고 저장한다', async () => {
    const { write } = await openEdit({ practiceRoom: { ...ROOM, deleted: true } });
    expect(screen.getByRole('button', { name: /^장소/ })).toHaveTextContent('합정 A룸');
    save();
    await waitFor(() => expect(write.updated).toHaveLength(1));
    expect(write.updated[0]).toMatchObject({ practiceRoomId: ROOM.id });
  });
});

describe('화면에서 확인(바꾼 값만)', () => {
  it('이미 시작한 일정(아직 안 끝남)은 시작을 바꾸지 않으면 지금 이전이어도 저장할 수 있다', async () => {
    const { write } = await openEdit({
      startAt: '2026-11-27T04:00:00Z',
      endAt: '2026-11-27T06:00:00Z',
      votingEnabled: false,
      voteDeadline: null,
      capacity: null,
      myStatus: 'REQUIRED',
    });
    type('제목', '주말 연습');
    save();
    await waitFor(() => expect(write.updated).toHaveLength(1));
  });

  it('시작을 지금 이전으로 바꾸면 "지금 이후의 시각을 골라 주세요"이다', async () => {
    const { write } = await openEdit();
    type('날짜', '2026-11-26');
    save();
    expect(await screen.findByText('지금 이후의 시각을 골라 주세요')).toBeInTheDocument();
    expect(write.updated).toHaveLength(0);
  });

  it('마감을 시작보다 늦게 바꾸면 "지금 이후, 시작 전까지로 골라 주세요"이다', async () => {
    const { write } = await openEdit();
    type('투표 마감 날짜', '2026-11-30');
    save();
    expect(await screen.findByText('지금 이후, 시작 전까지로 골라 주세요')).toBeInTheDocument();
    expect(write.updated).toHaveLength(0);
  });

  it('마감은 그대로 두고 시작만 마감보다 앞으로 옮기면 마감 칸에 "지금 이후, 시작 전까지로 골라 주세요"이다', async () => {
    const { write } = await openEdit();
    // 마감은 11월 27일 오후 7:00. 시작을 같은 날 오후 5:00으로 옮긴다
    type('날짜', '2026-11-27');
    pickTime('시작', '17', '00');
    save();
    expect(await screen.findByText('지금 이후, 시작 전까지로 골라 주세요')).toBeInTheDocument();
    expect(write.updated).toHaveLength(0);
  });

  it('마감을 건드린 적이 없으면 시작을 바꿔도 마감을 다시 계산하지 않는다', async () => {
    await openEdit();
    pickTime('시작', '21', '00');
    expect(field('투표 마감 날짜')).toHaveValue('2026-11-27');
    expect(timeOf('투표 마감 시각')).toEqual(['19', '00']);
  });

  it('정원이 0이면 "1명 이상으로 써 주세요"이다', async () => {
    const { write } = await openEdit();
    type('투표로 받을 인원', '0');
    save();
    expect(await screen.findByText('1명 이상으로 써 주세요')).toBeInTheDocument();
    expect(write.updated).toHaveLength(0);
  });
});

describe('서버가 거절하면', () => {
  const reject = (code: string, status: number) => () => HttpResponse.json({ code }, { status });

  it('SCHEDULE_ENDED(409)는 버튼 위에 "끝난 일정은 고칠 수 없어요"를 보여 준다', async () => {
    await openEdit({}, { updateResponse: reject('SCHEDULE_ENDED', 409) });
    save();
    const bar = screen.getByTestId('bottom-action');
    expect(await within(bar).findByText('끝난 일정은 고칠 수 없어요')).toBeInTheDocument();
  });

  it('VOTING_CLOSED(409)는 버튼 위에 "투표가 마감되어 마감과 정원은 바꿀 수 없어요"를 보여 주고 상세를 다시 읽는다', async () => {
    const { api } = await openEdit({}, { updateResponse: reject('VOTING_CLOSED', 409) });
    const before = api.detailCalls;
    save();
    const bar = screen.getByTestId('bottom-action');
    expect(await within(bar).findByText('투표가 마감되어 마감과 정원은 바꿀 수 없어요')).toBeInTheDocument();
    await waitFor(() => expect(api.detailCalls).toBeGreaterThan(before));
  });

  it('CAPACITY_BELOW_CONFIRMED(409)는 정원 칸 아래에 "지금 참여한 인원보다 적게 정할 수 없어요"를 보여 준다', async () => {
    await openEdit({}, { updateResponse: reject('CAPACITY_BELOW_CONFIRMED', 409) });
    type('투표로 받을 인원', '3');
    save();
    expect(await screen.findByText('지금 참여한 인원보다 적게 정할 수 없어요')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: '투표로 받을 인원' })).toHaveAttribute('aria-invalid', 'true');
  });

  it.each([
    ['INVALID_SCHEDULE_TITLE', '이모지 없이 50자까지 써 주세요'],
    ['INVALID_START_AT', '지금 이후의 시각을 골라 주세요'],
    ['INVALID_DURATION', '끝나는 시각이 지금 이후가 되게 골라 주세요'],
    ['INVALID_VOTE_DEADLINE', '지금 이후, 시작 전까지로 골라 주세요'],
    ['INVALID_CAPACITY', '1명 이상으로 써 주세요'],
    ['INVALID_PRACTICE_ROOM', '고른 연습실이 삭제됐어요. 다시 골라 주세요'],
    ['INVALID_SCHEDULE_MEMO', '이모지 없이 300자까지 써 주세요'],
  ])('%s(400) → 그 칸 아래에 "%s"', async (code, message) => {
    await openEdit({}, { updateResponse: reject(code, 400) });
    save();
    expect(await screen.findByText(message)).toBeInTheDocument();
  });

  it('팀장이 아니라는 응답(403)은 버튼 위에 "이 일을 할 권한이 없어요"를 보여 주고, 입력은 그대로다', async () => {
    await openEdit({}, { updateResponse: reject('NOT_TEAM_LEADER', 403) });
    type('제목', '주말 연습');
    save();
    const bar = screen.getByTestId('bottom-action');
    expect(await within(bar).findByRole('alert')).toHaveTextContent('이 일을 할 권한이 없어요');
    expect(screen.getByRole('textbox', { name: '제목' })).toHaveValue('주말 연습');
  });

  it('403을 받은 사이 팀장이 바뀌어도 화면과 입력은 그대로 남는다', async () => {
    await openEdit({}, { updateResponse: reject('NOT_TEAM_LEADER', 403) });
    // 그 사이 팀장이 바뀌어, 팀 정보를 다시 읽으면 팀원으로 돌아온다
    server.use(
      http.get('/api/teams/7', () =>
        HttpResponse.json({ id: 7, name: '블랙홀', description: null, leaderName: '김서연', myRole: 'MEMBER' }),
      ),
    );
    type('제목', '주말 연습');
    save();
    const bar = screen.getByTestId('bottom-action');
    expect(await within(bar).findByRole('alert')).toHaveTextContent('이 일을 할 권한이 없어요');
    expect(screen.getByRole('textbox', { name: '제목' })).toHaveValue('주말 연습');
    // 팀 정보가 다시 읽혀도(읽는다면) 화면이 바뀔 시간을 준다
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 100));
    });
    expect(screen.getByRole('button', { name: /일정 만들기|저장/ })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /팀장만/ })).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: '제목' })).toBeInTheDocument();
  });

  it('그 밖의 오류(503)는 버튼 위에 공통 문구를 보여 주고 입력은 그대로다', async () => {
    await openEdit({}, { updateResponse: reject('SERVER_BUSY', 503) });
    type('제목', '주말 연습');
    save();
    const bar = screen.getByTestId('bottom-action');
    expect(await within(bar).findByRole('alert')).toHaveTextContent('지금 사용하는 사람이 많아요');
    expect(screen.getByRole('textbox', { name: '제목' })).toHaveValue('주말 연습');
  });
});

describe('상태 화면', () => {
  function openRaw(options: {
    myRole?: 'LEADER' | 'MEMBER';
    detail?: Partial<FakeScheduleDetail>;
    notFound?: boolean;
  }) {
    server.use(refreshOk);
    performanceServer({ myRole: options.myRole ?? 'LEADER' });
    scheduleServer({
      myRole: options.myRole ?? 'LEADER',
      detail: scheduleDetail(options.detail),
      detailResponse: options.notFound
        ? () => HttpResponse.json({ code: 'SCHEDULE_NOT_FOUND' }, { status: 404 })
        : undefined,
    });
    scheduleWriteServer();
    return openApp('/teams/7/schedules/12/edit');
  }

  it('끝난 일정은 "끝난 일정은 고칠 수 없어요"와 "일정 상세로"를 보여 주고 입력칸이 없다', async () => {
    openRaw({ detail: { status: 'DONE', votingClosed: true } });
    expect(await screen.findByRole('heading', { name: '끝난 일정은 고칠 수 없어요' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '일정 상세로' })).toHaveAttribute('href', '/teams/7/schedules/12');
    expect(screen.queryByRole('textbox', { name: '제목' })).not.toBeInTheDocument();
  });

  it('팀원에게는 "일정은 팀장만 고칠 수 있어요"와 "일정 상세로"를 보여 준다', async () => {
    openRaw({ myRole: 'MEMBER' });
    expect(await screen.findByRole('heading', { name: '일정은 팀장만 고칠 수 있어요' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '일정 상세로' })).toHaveAttribute('href', '/teams/7/schedules/12');
  });

  it('없는 일정(404)이면 "찾을 수 없는 일정이에요"와 "일정 목록으로"를 보여 준다', async () => {
    openRaw({ notFound: true });
    expect(await screen.findByRole('heading', { name: '찾을 수 없는 일정이에요' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '일정 목록으로' })).toHaveAttribute('href', '/teams/7/schedules');
  });

  it('주소의 팀과 일정의 팀이 다르면 찾을 수 없는 일정이다', async () => {
    openRaw({ detail: { teamId: 9 } });
    expect(await screen.findByRole('heading', { name: '찾을 수 없는 일정이에요' })).toBeInTheDocument();
  });

  it('불러오지 못하면 "불러오지 못했어요"와 "다시 불러오기"를 보여 준다', async () => {
    server.use(refreshOk);
    performanceServer({ myRole: 'LEADER' });
    scheduleServer({ myRole: 'LEADER', detailResponse: () => HttpResponse.json({ code: 'X' }, { status: 500 }) });
    scheduleWriteServer();
    openApp('/teams/7/schedules/12/edit');
    expect(await screen.findByRole('heading', { name: '불러오지 못했어요' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '다시 불러오기' })).toBeInTheDocument();
  });

  it('불러오는 동안은 뼈대 화면(상태 "불러오는 중")이다', async () => {
    vi.useRealTimers();
    server.use(refreshOk);
    performanceServer({ myRole: 'LEADER' });
    scheduleServer({
      myRole: 'LEADER',
      detailResponse: () => new Promise<Response>(() => {}) as unknown as Response,
    });
    scheduleWriteServer();
    openApp('/teams/7/schedules/12/edit');
    expect(await screen.findByRole('status', { name: /불러오는 중/ }, { timeout: 3_000 })).toBeInTheDocument();
  });
});
