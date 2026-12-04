import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openApp, refreshOk } from '../test/openApp';
import { performanceServer } from '../test/performanceApi';
import { scheduleServer, type ScheduleWriteOptions } from '../test/scheduleApi';
import { confirm, openDial, optionsOf } from '../test/dial';
import {
  durationTrigger,
  field,
  openScheduleForm,
  pickDuration,
  pickStart,
  pickTime,
  timeOf,
  type,
} from '../test/scheduleFormPage';
import { server } from '../test/server';

// 03_Schedule_spec.md 화면 섹션의 "일정 만들기", "상태별 화면". DESIGN.md 6번 "입력칸", "날짜와 시각 입력", "체크박스와 토글"
// 기준 시각: 한국 시간 11월 27일(금) 14:00. 장소와 필수 참여자 시트는 ScheduleCreateSheets.test.tsx에서 다룬다

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-27T05:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

function openCreate(write: ScheduleWriteOptions = {}) {
  return openScheduleForm('/teams/7/schedules/new', {
    write,
    ready: () => screen.findByRole('textbox', { name: '제목' }),
  });
}

const submit = () => fireEvent.click(screen.getByRole('button', { name: '일정 만들기' }));
const voting = () => screen.getByRole('switch', { name: '참여 투표 받기' });

/** 보낼 수 있는 가장 짧은 입력: 제목과 시작 */
function fillMinimum() {
  type('제목', '자유 연습');
  pickStart();
}

describe('화면', () => {
  it('상단 바의 뒤로와 제목 "일정 만들기", 주요 버튼 "일정 만들기"가 있다', async () => {
    await openCreate();
    expect(screen.getByTestId('screen-schedule-new')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '뒤로' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: '일정 만들기' })).toBeInTheDocument();
    const action = screen.getByTestId('bottom-action');
    expect(within(action).getByRole('button', { name: '일정 만들기' })).toHaveAttribute('data-variant', 'primary');
  });

  it('입력칸 순서: 제목, 날짜, 시작, 연습 시간, 장소, 메모, 참여 투표 받기, 필수 참여자', async () => {
    await openCreate();
    const order = [
      screen.getByRole('textbox', { name: '제목' }),
      field('날짜'),
      screen.getByRole('group', { name: '시작' }),
      durationTrigger(),
      screen.getByRole('button', { name: /^장소/ }),
      screen.getByRole('textbox', { name: '메모 (선택)' }),
      voting(),
      screen.getByRole('button', { name: /^필수 참여자/ }),
    ];
    for (let index = 1; index < order.length; index += 1) {
      expect(order[index - 1]!.compareDocumentPosition(order[index]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });

  it('제목: 안내 문구 "자유 연습", 50자 제한, 글자 수 0/50', async () => {
    await openCreate();
    const title = screen.getByRole('textbox', { name: '제목' });
    expect(title).toHaveAttribute('placeholder', '자유 연습');
    expect(title).toHaveAttribute('maxlength', '50');
    expect(screen.getAllByTestId('char-count')[0]).toHaveTextContent('0/50');
  });

  it('날짜는 type="date" 칸, 연습 시간은 처음 값이 2시간이다(30분 ~ 24시간)', async () => {
    await openCreate();
    expect(field('날짜')).toHaveAttribute('type', 'date');
    expect(durationTrigger()).toHaveTextContent('2시간');
    const hours = optionsOf(openDial(durationTrigger(), '연습 시간'), '시간');
    expect(hours[0]).toBe('0시간');
    expect(hours.at(-1)).toBe('24시간');
  });

  it('메모는 "메모 (선택)", 300자 제한이다', async () => {
    await openCreate();
    expect(screen.getByRole('textbox', { name: '메모 (선택)' })).toHaveAttribute('maxlength', '300');
  });

  it('장소는 처음에 "고르기", 필수 참여자는 "0명"이고 안내 "공연 명단을 불러와 한 번에 고를 수 있어요"가 있다', async () => {
    await openCreate();
    expect(screen.getByRole('button', { name: /^장소/ })).toHaveTextContent('고르기');
    const required = screen.getByRole('button', { name: /^필수 참여자/ });
    expect(required).toHaveTextContent('0명');
    expect(screen.getByText('공연 명단을 불러와 한 번에 고를 수 있어요')).toBeInTheDocument();
  });

  it('팀원에게는 팀장만 만들 수 있다고 알리고 일정 목록으로 가는 버튼을 둔다', async () => {
    server.use(refreshOk);
    performanceServer({ myRole: 'MEMBER' });
    scheduleServer({ myRole: 'MEMBER' });
    openApp('/teams/7/schedules/new');
    expect(await screen.findByRole('heading', { name: '일정은 팀장만 만들 수 있어요' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '일정 목록으로' })).toHaveAttribute('href', '/teams/7/schedules');
    expect(screen.queryByRole('textbox', { name: '제목' })).not.toBeInTheDocument();
  });
});

describe('끝나는 시각 안내', () => {
  it('날짜와 시작을 고르기 전에는 없다', async () => {
    await openCreate();
    expect(screen.queryByTestId('end-hint')).not.toBeInTheDocument();
  });

  it('같은 날 끝나면 시각만: "오후 9:00에 끝나요"', async () => {
    await openCreate();
    pickStart();
    expect(screen.getByTestId('end-hint')).toHaveTextContent('오후 9:00에 끝나요');
  });

  it('연습 시간을 바꾸면 따라 바뀌고, 날짜가 넘어가면 날짜를 포함한다', async () => {
    await openCreate();
    pickStart('2026-11-28', '22', '00');
    pickDuration(240);
    expect(screen.getByTestId('end-hint')).toHaveTextContent('11월 29일 (일) 오전 2:00에 끝나요');
  });
});

describe('참여 투표 받기', () => {
  it('처음에는 꺼져 있고, 안내 "만든 뒤에는 바꿀 수 없어요"와 꺼짐 설명이 있다', async () => {
    await openCreate();
    expect(voting()).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByText('만든 뒤에는 바꿀 수 없어요')).toBeInTheDocument();
    expect(screen.getByText('팀원은 모두 제외로 시작하고, 필수 참여자만 참여해요')).toBeInTheDocument();
    expect(screen.queryByLabelText('투표 마감 날짜')).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: '투표로 받을 인원' })).not.toBeInTheDocument();
  });

  it('켜면 설명이 바뀌고, 투표 마감(날짜와 시각)과 투표로 받을 인원 칸이 나타난다', async () => {
    await openCreate();
    fireEvent.click(voting());
    expect(voting()).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByText('팀원은 모두 선택 참여자가 되고, 마감 전까지 참여와 불참을 골라요')).toBeInTheDocument();
    expect(screen.queryByText('팀원은 모두 제외로 시작하고, 필수 참여자만 참여해요')).not.toBeInTheDocument();
    expect(field('투표 마감 날짜')).toHaveAttribute('type', 'date');
    expect(screen.getByRole('group', { name: '투표 마감 시각' })).toBeInTheDocument();
    const capacity = screen.getByRole('textbox', { name: '투표로 받을 인원' });
    expect(capacity).toHaveAttribute('inputmode', 'numeric');
    expect(screen.getByTestId('field-unit')).toHaveTextContent('명');
    expect(screen.getByText('필수 참여자는 세지 않아요. 비워 두면 제한이 없어요')).toBeInTheDocument();
  });

  it('다시 끄면 칸이 사라진다', async () => {
    await openCreate();
    fireEvent.click(voting());
    fireEvent.click(voting());
    expect(screen.queryByLabelText('투표 마감 날짜')).not.toBeInTheDocument();
  });
});

describe('투표 마감의 기본값: 만든 시점부터 24시간 뒤를 10분 단위로 올림, 시작이 더 이르면 시작', () => {
  it('시작이 멀면 내일 14:00(11월 28일 오후 2:00)이다', async () => {
    await openCreate();
    pickStart('2026-12-05', '19', '00');
    fireEvent.click(voting());
    expect(field('투표 마감 날짜')).toHaveValue('2026-11-28');
    expect(timeOf('투표 마감 시각')).toEqual(['14', '00']);
  });

  it('시작이 24시간 안이면 시작과 같은 시각이다', async () => {
    await openCreate();
    pickStart('2026-11-28', '10', '00');
    fireEvent.click(voting());
    expect(field('투표 마감 날짜')).toHaveValue('2026-11-28');
    expect(timeOf('투표 마감 시각')).toEqual(['10', '00']);
  });

  it('손대기 전까지는 시작이 바뀔 때 다시 계산한다', async () => {
    await openCreate();
    pickStart('2026-11-28', '10', '00');
    fireEvent.click(voting());
    pickTime('시작', '19', '00');
    expect(timeOf('투표 마감 시각')).toEqual(['14', '00']);
  });

  it('마감 시각 시트에서 바꾸지 않고 확인하면 손댄 것이 아니어서, 시작을 바꾸면 다시 계산하고 voteDeadline은 보내지 않는다', async () => {
    const { write } = await openCreate();
    type('제목', '자유 연습');
    pickStart('2026-11-28', '10', '00');
    fireEvent.click(voting());
    confirm(
      openDial(within(screen.getByRole('group', { name: '투표 마감 시각' })).getByRole('button'), '투표 마감 시각'),
    );
    pickTime('시작', '19', '00');
    expect(timeOf('투표 마감 시각')).toEqual(['14', '00']);
    submit();
    await waitFor(() => expect(write.created).toHaveLength(1));
    expect(write.created[0]).toMatchObject({ votingEnabled: true, voteDeadline: null });
  });

  it('마감을 손댄 뒤에는 시작이 바뀌어도 그대로 둔다', async () => {
    await openCreate();
    pickStart('2026-12-05', '19', '00');
    fireEvent.click(voting());
    type('투표 마감 날짜', '2026-12-03');
    pickStart('2026-12-06', '19', '00');
    expect(field('투표 마감 날짜')).toHaveValue('2026-12-03');
  });

  it('시작을 고르기 전에 켜면 비어 있다가, 시작을 고르면 채워진다', async () => {
    await openCreate();
    fireEvent.click(voting());
    expect(field('투표 마감 날짜')).toHaveValue('');
    pickStart('2026-12-05', '19', '00');
    expect(field('투표 마감 날짜')).toHaveValue('2026-11-28');
  });
});

describe('보내기', () => {
  it('투표 없이 가장 짧게: 한국 시간 오프셋이 붙은 시작과 비운 값은 null, 필수 참여자는 빈 목록이다', async () => {
    const { write } = await openCreate();
    fillMinimum();
    submit();
    await waitFor(() => expect(write.created).toHaveLength(1));
    expect(write.created[0]).toEqual({
      title: '자유 연습',
      startAt: '2026-11-28T19:00:00+09:00',
      durationMinutes: 120,
      practiceRoomId: null,
      memo: null,
      votingEnabled: false,
      voteDeadline: null,
      capacity: null,
      requiredAccountIds: [],
    });
  });

  it('투표를 받으면 정원과 메모를 보내고, 마감을 건드리지 않았으면 voteDeadline은 보내지 않는다(서버가 기본값을 정한다). 제목과 메모의 앞뒤 공백은 지운다', async () => {
    const { write } = await openCreate();
    type('제목', '  자유 연습  ');
    pickStart();
    pickDuration(90);
    type('메모 (선택)', ' 물 챙기기 ');
    fireEvent.click(voting());
    type('투표로 받을 인원', '8');
    submit();
    await waitFor(() => expect(write.created).toHaveLength(1));
    expect(write.created[0]).toMatchObject({
      title: '자유 연습',
      durationMinutes: 90,
      memo: '물 챙기기',
      votingEnabled: true,
      voteDeadline: null,
      capacity: 8,
    });
  });

  it('화면에 보이는 마감 값은 미리보기일 뿐이라, 시작을 바꿔 다시 계산돼도 보내지 않는다', async () => {
    const { write } = await openCreate();
    type('제목', '자유 연습');
    pickStart('2026-11-28', '10', '00');
    fireEvent.click(voting());
    pickTime('시작', '19', '00');
    expect(timeOf('투표 마감 시각')).toEqual(['14', '00']);
    submit();
    await waitFor(() => expect(write.created).toHaveLength(1));
    expect(write.created[0]).toMatchObject({ votingEnabled: true, voteDeadline: null });
  });

  it('마감 날짜를 손댔으면 그 값을 보낸다', async () => {
    const { write } = await openCreate();
    fillMinimum();
    fireEvent.click(voting());
    // 시작을 멀리 옮겨 기본 마감(11월 28일 14:00)과 다른 날짜를 고를 수 있게 한다
    pickStart('2026-11-30');
    type('투표 마감 날짜', '2026-11-29');
    submit();
    await waitFor(() => expect(write.created).toHaveLength(1));
    expect(write.created[0]).toMatchObject({ voteDeadline: '2026-11-29T14:00:00+09:00' });
  });

  it('마감 시각을 손댔으면 그 값을 보낸다', async () => {
    const { write } = await openCreate();
    fillMinimum();
    fireEvent.click(voting());
    pickTime('투표 마감 시각', '12', '30');
    submit();
    await waitFor(() => expect(write.created).toHaveLength(1));
    expect(write.created[0]).toMatchObject({ voteDeadline: '2026-11-28T12:30:00+09:00' });
  });

  it('투표를 켰다가 끄면 마감과 정원은 보내지 않는다', async () => {
    const { write } = await openCreate();
    fillMinimum();
    fireEvent.click(voting());
    type('투표로 받을 인원', '8');
    fireEvent.click(voting());
    submit();
    await waitFor(() => expect(write.created).toHaveLength(1));
    expect(write.created[0]).toMatchObject({ votingEnabled: false, voteDeadline: null, capacity: null });
  });

  it('투표를 받고 정원을 비워 두면 capacity는 null이다', async () => {
    const { write } = await openCreate();
    fillMinimum();
    fireEvent.click(voting());
    submit();
    await waitFor(() => expect(write.created).toHaveLength(1));
    expect(write.created[0]).toMatchObject({ votingEnabled: true, capacity: null });
  });

  it('만들면 일정 상세로 가고 토스트 "일정을 만들었어요"를 띄우며, 첫 화면과 일정 목록을 새로 읽도록 표시한다', async () => {
    const { router, queryClient } = await openCreate();
    queryClient.setQueryData(['home'], { nextSchedule: null, pendingVotes: [], unwatchedVideos: [] });
    queryClient.setQueryData(['teams', 7, 'schedules', 'UPCOMING'], { pages: [], pageParams: [] });
    fillMinimum();
    submit();
    await waitFor(() => expect(router.state.location.pathname).toBe('/teams/7/schedules/77'));
    expect(await screen.findByText('일정을 만들었어요')).toBeInTheDocument();
    expect(queryClient.getQueryState(['home'])?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(['teams', 7, 'schedules', 'UPCOMING'])?.isInvalidated).toBe(true);
  });

  it('쓰던 내용이 있는데 뒤로 가려 하면 "쓰던 내용을 버릴까요?"를 묻는다', async () => {
    await openCreate();
    type('제목', '자유 연습');
    fireEvent.click(screen.getByRole('button', { name: '뒤로' }));
    expect(await screen.findByRole('alertdialog', { name: '쓰던 내용을 버릴까요?' })).toBeInTheDocument();
  });
});

describe('화면에서 확인', () => {
  const noRequest = (write: { created: unknown[] }) => expect(write.created).toHaveLength(0);

  it('제목이 비었거나 이모지가 있거나 50자를 넘으면 "이모지 없이 50자까지 써 주세요"이고 보내지 않는다', async () => {
    const { write } = await openCreate();
    pickStart();
    for (const value of ['', '연습 😀', '가'.repeat(51)]) {
      type('제목', value);
      submit();
      expect(await screen.findByText('이모지 없이 50자까지 써 주세요')).toBeInTheDocument();
      expect(screen.getByRole('textbox', { name: '제목' })).toHaveAttribute('aria-invalid', 'true');
    }
    noRequest(write);
  });

  it('날짜와 시작을 안 골랐으면 칸 아래에 알린다', async () => {
    const { write } = await openCreate();
    type('제목', '자유 연습');
    submit();
    expect(await screen.findByText('날짜를 골라 주세요')).toBeInTheDocument();
    expect(screen.getByText('시각을 골라 주세요')).toBeInTheDocument();
    noRequest(write);
  });

  it('시작이 지금 이전이면 "지금 이후의 시각을 골라 주세요"이다', async () => {
    const { write } = await openCreate();
    type('제목', '자유 연습');
    pickStart('2026-11-27', '13', '00');
    submit();
    expect(await screen.findByText('지금 이후의 시각을 골라 주세요')).toBeInTheDocument();
    noRequest(write);
  });

  it('마감이 지금 이전이거나 시작보다 늦으면 "지금 이후, 시작 전까지로 골라 주세요"이다', async () => {
    const { write } = await openCreate();
    fillMinimum();
    fireEvent.click(voting());
    type('투표 마감 날짜', '2026-11-27');
    pickTime('투표 마감 시각', '13', '00');
    submit();
    expect(await screen.findByText('지금 이후, 시작 전까지로 골라 주세요')).toBeInTheDocument();
    type('투표 마감 날짜', '2026-11-29');
    submit();
    await waitFor(() => expect(screen.getByText('지금 이후, 시작 전까지로 골라 주세요')).toBeInTheDocument());
    noRequest(write);
  });

  it('마감이 시작과 같은 시각이면 보낼 수 있다', async () => {
    const { write } = await openCreate();
    fillMinimum();
    fireEvent.click(voting());
    type('투표 마감 날짜', '2026-11-28');
    pickTime('투표 마감 시각', '19', '00');
    submit();
    await waitFor(() => expect(write.created).toHaveLength(1));
  });

  it.each(['0', '-1', '1.5', '여덟'])('정원이 "%s"이면 "1명 이상으로 써 주세요"이다', async (value) => {
    const { write } = await openCreate();
    fillMinimum();
    fireEvent.click(voting());
    type('투표로 받을 인원', value);
    submit();
    expect(await screen.findByText('1명 이상으로 써 주세요')).toBeInTheDocument();
    noRequest(write);
  });

  it('메모가 300자를 넘거나 이모지가 있으면 "이모지 없이 300자까지 써 주세요"이다', async () => {
    const { write } = await openCreate();
    fillMinimum();
    for (const value of ['가'.repeat(301), '메모 😀']) {
      type('메모 (선택)', value);
      submit();
      expect(await screen.findByText('이모지 없이 300자까지 써 주세요')).toBeInTheDocument();
    }
    noRequest(write);
  });

  it('첫 오류 칸(제목)으로 포커스를 옮긴다', async () => {
    await openCreate();
    submit();
    await waitFor(() => expect(screen.getByRole('textbox', { name: '제목' })).toHaveFocus());
  });
});

describe('서버가 거절하면', () => {
  const reject =
    (code: string, status = 400) =>
    () =>
      HttpResponse.json({ code }, { status });

  async function fillAll(write: ScheduleWriteOptions) {
    const opened = await openCreate(write);
    fillMinimum();
    fireEvent.click(voting());
    type('투표로 받을 인원', '8');
    submit();
    return opened;
  }

  it.each([
    ['INVALID_SCHEDULE_TITLE', '이모지 없이 50자까지 써 주세요'],
    ['INVALID_START_AT', '지금 이후의 시각을 골라 주세요'],
    ['INVALID_DURATION', '끝나는 시각이 지금 이후가 되게 골라 주세요'],
    ['INVALID_VOTE_DEADLINE', '지금 이후, 시작 전까지로 골라 주세요'],
    ['INVALID_CAPACITY', '1명 이상으로 써 주세요'],
    ['INVALID_PRACTICE_ROOM', '고른 연습실이 삭제됐어요. 다시 골라 주세요'],
    ['INVALID_SCHEDULE_MEMO', '이모지 없이 300자까지 써 주세요'],
  ])('%s → 그 칸 아래에 "%s"', async (code, message) => {
    await fillAll({ createResponse: reject(code) });
    expect(await screen.findByText(message)).toBeInTheDocument();
  });

  it('입력한 내용은 지우지 않는다', async () => {
    await fillAll({ createResponse: reject('INVALID_START_AT') });
    await screen.findByText('지금 이후의 시각을 골라 주세요');
    expect(screen.getByRole('textbox', { name: '제목' })).toHaveValue('자유 연습');
    expect(field('날짜')).toHaveValue('2026-11-28');
  });

  it('팀장이 아니라는 응답(403)은 버튼 위에 "이 일을 할 권한이 없어요"를 보여 주고, 입력은 그대로다', async () => {
    await fillAll({ createResponse: reject('NOT_TEAM_LEADER', 403) });
    const bar = screen.getByTestId('bottom-action');
    expect(await within(bar).findByRole('alert')).toHaveTextContent('이 일을 할 권한이 없어요');
    expect(screen.getByRole('textbox', { name: '제목' })).toHaveValue('자유 연습');
  });

  it('403을 받은 사이 팀장이 바뀌어도 화면과 입력은 그대로 남는다', async () => {
    await openCreate({ createResponse: reject('NOT_TEAM_LEADER', 403) });
    // 그 사이 팀장이 바뀌어, 팀 정보를 다시 읽으면 팀원으로 돌아온다
    server.use(
      http.get('/api/teams/7', () =>
        HttpResponse.json({ id: 7, name: '블랙홀', description: null, leaderName: '김서연', myRole: 'MEMBER' }),
      ),
    );
    fillMinimum();
    submit();
    const bar = screen.getByTestId('bottom-action');
    expect(await within(bar).findByRole('alert')).toHaveTextContent('이 일을 할 권한이 없어요');
    expect(screen.getByRole('textbox', { name: '제목' })).toHaveValue('자유 연습');
    // 팀 정보가 다시 읽혀도(읽는다면) 화면이 바뀔 시간을 준다
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 100));
    });
    expect(screen.getByRole('button', { name: /일정 만들기|저장/ })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /팀장만/ })).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: '제목' })).toBeInTheDocument();
  });

  it('그 밖의 오류(503)는 버튼 위에 공통 문구를 보여 주고, 입력은 그대로다', async () => {
    await fillAll({ createResponse: reject('SERVER_BUSY', 503) });
    const bar = screen.getByTestId('bottom-action');
    expect(await within(bar).findByRole('alert')).toHaveTextContent('지금 사용하는 사람이 많아요');
    expect(screen.getByRole('textbox', { name: '제목' })).toHaveValue('자유 연습');
  });

  it('보내는 동안 버튼은 요청 중 표시이고 다시 누를 수 없다', async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { write } = await openCreate({
      createResponse: () => gate.then(() => HttpResponse.json({ code: 'X' }, { status: 503 })) as unknown as Response,
    });
    fillMinimum();
    submit();
    submit();
    await act(async () => {});
    expect(write.created).toHaveLength(1);
    release();
  });
});
