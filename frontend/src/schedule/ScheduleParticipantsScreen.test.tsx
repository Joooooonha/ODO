import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { openApp, refreshOk } from '../test/openApp';
import { performanceServer } from '../test/performanceApi';
import {
  participantServer,
  PARTICIPANTS,
  scheduleDetail,
  scheduleServer,
  type FakeScheduleDetail,
  type ParticipantServerOptions,
} from '../test/scheduleApi';
import { server } from '../test/server';

// 03_Schedule_spec.md 화면 섹션의 "참여자 목록", "상태별 화면". DESIGN.md 6번 "목록 행", "시트와 대화상자"
// 일정은 12번(투표 일정). 참여자: 필수 박준하, 참여 김서연, 투표 전 이도윤과 최민수, 불참 정하늘

async function openParticipants(
  patch: Partial<FakeScheduleDetail> = {},
  options: ParticipantServerOptions = {},
  myRole: 'LEADER' | 'MEMBER' = 'LEADER',
) {
  server.use(refreshOk);
  performanceServer({ myRole });
  const schedule = scheduleServer({ myRole, detail: scheduleDetail(patch) });
  const api = participantServer(options);
  const app = openApp('/teams/7/schedules/12/participants');
  await screen.findByRole('region', { name: /^필수/ });
  return { ...app, api, schedule };
}

const group = (name: string) => screen.getByRole('region', { name: new RegExp(`^${name}`) });
const hasGroup = (name: string) => screen.queryByRole('region', { name: new RegExp(`^${name}`) }) !== null;
/** 화면 읽기 프로그램이 읽는 글자: 숨긴 것(aria-hidden, 아바타의 첫 글자)은 뺀다 */
const readable = (node: HTMLElement) => {
  const clone = node.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('[aria-hidden="true"]').forEach((hidden) => hidden.remove());
  return clone.textContent?.replace(/\s+/g, ' ').trim();
};
const rowsOf = (name: string) => within(group(name)).getAllByTestId('participant').map(readable);
const row = (text: string) => screen.getByText(text).closest('[data-testid="participant"]') as HTMLElement;

describe('화면', () => {
  it('상단 바의 뒤로와 제목 "참여자"가 있고, 회색 바탕에 흰 묶음이다', async () => {
    await openParticipants();
    expect(screen.getByTestId('screen-schedule-participants')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '뒤로' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: '참여자' })).toBeInTheDocument();
    expect(group('필수')).toHaveAttribute('data-tone', 'white');
  });

  it('투표 일정은 필수, 참여, 투표 전, 불참 순서로 묶고, 묶음 안은 서버가 준 순서 그대로다', async () => {
    await openParticipants();
    expect(screen.getAllByRole('region').filter((node) => node.hasAttribute('data-tone'))).toHaveLength(4);
    expect(rowsOf('필수')).toEqual(['24기 박준하']);
    expect(rowsOf('참여')).toEqual(['23기 김서연']);
    expect(rowsOf('투표 전')).toEqual(['이도윤', '22기 최민수']);
    expect(rowsOf('불참')).toEqual(['25기 정하늘']);
    const headings = screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent);
    expect(headings).toEqual(['필수 1', '참여 1', '투표 전 2', '불참 1']);
  });

  it('행은 아바타와 "기수 이름"이고, 기수가 없으면 이름만 쓴다', async () => {
    await openParticipants();
    expect(within(row('24기 박준하')).getByTestId('avatar')).toBeInTheDocument();
    expect(within(row('이도윤')).getByTestId('avatar')).toBeInTheDocument();
  });

  it('0명인 묶음은 두지 않는다', async () => {
    await openParticipants({}, { participants: PARTICIPANTS.filter((item) => item.status === 'REQUIRED') });
    expect(hasGroup('필수')).toBe(true);
    for (const name of ['참여', '투표 전', '불참']) expect(hasGroup(name)).toBe(false);
  });

  it('투표가 마감되면 "투표 전" 묶음은 "투표 안 함"이다', async () => {
    await openParticipants({ votingClosed: true });
    expect(hasGroup('투표 전')).toBe(false);
    expect(rowsOf('투표 안 함')).toEqual(['이도윤', '22기 최민수']);
  });

  it('투표 없는 일정은 필수와 제외로 묶는다', async () => {
    await openParticipants(
      { votingEnabled: false, voteDeadline: null, capacity: null },
      {
        participants: [
          { accountId: 42, name: '박준하', generation: 24, status: 'REQUIRED', vote: null },
          { accountId: 50, name: '김서연', generation: 23, status: 'EXCLUDED', vote: null },
        ],
      },
    );
    expect(rowsOf('필수')).toEqual(['24기 박준하']);
    expect(rowsOf('제외')).toEqual(['23기 김서연']);
    expect(hasGroup('참여')).toBe(false);
  });
});

describe('누르기', () => {
  it('팀장이고 끝나기 전이면 행이 꺾쇠가 있는 버튼이다', async () => {
    await openParticipants();
    const button = screen.getByRole('button', { name: /24기 박준하/ });
    expect(within(button).getByTestId('row-chevron')).toBeInTheDocument();
    expect(screen.getAllByTestId('row-chevron')).toHaveLength(5);
  });

  it('팀원에게는 행에 꺾쇠도 버튼도 없다', async () => {
    await openParticipants({}, {}, 'MEMBER');
    expect(screen.queryAllByTestId('row-chevron')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: /박준하/ })).not.toBeInTheDocument();
    expect(rowsOf('필수')).toEqual(['24기 박준하']);
  });

  it('끝난 일정이면 팀장에게도 꺾쇠와 버튼이 없다', async () => {
    await openParticipants({ status: 'DONE' });
    expect(screen.queryAllByTestId('row-chevron')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: /박준하/ })).not.toBeInTheDocument();
  });
});

describe('상태 바꾸기 시트', () => {
  async function openSheet(
    label: string,
    patch: Partial<FakeScheduleDetail> = {},
    options: ParticipantServerOptions = {},
  ) {
    const opened = await openParticipants(patch, options);
    fireEvent.click(screen.getByRole('button', { name: new RegExp(label) }));
    const sheet = await screen.findByRole('dialog', { name: label });
    return { ...opened, sheet };
  }
  const option = (sheet: HTMLElement, name: string) => within(sheet).getByRole('button', { name });
  const apply = (sheet: HTMLElement) => within(sheet).getByRole('button', { name: '상태 바꾸기' });

  it('제목은 그 사람의 "기수 이름"이고, 투표 일정의 선택 버튼은 "필수"와 "선택", 지금 상태가 골라져 있다', async () => {
    const { sheet } = await openSheet('24기 박준하');
    const options = within(sheet).getAllByTestId('status-option');
    expect(options.map((node) => node.textContent)).toEqual(['필수', '선택']);
    expect(option(sheet, '필수')).toHaveAttribute('aria-current', 'true');
    expect(option(sheet, '선택')).not.toHaveAttribute('aria-current');
    expect(apply(sheet)).toHaveAttribute('data-variant', 'primary');
  });

  it('투표 없는 일정의 선택 버튼은 "필수"와 "제외"다', async () => {
    const { sheet } = await openSheet(
      '24기 박준하',
      { votingEnabled: false, voteDeadline: null, capacity: null },
      { participants: [{ accountId: 42, name: '박준하', generation: 24, status: 'REQUIRED', vote: null }] },
    );
    expect(
      within(sheet)
        .getAllByTestId('status-option')
        .map((node) => node.textContent),
    ).toEqual(['필수', '제외']);
  });

  it('지금 상태 그대로면 "상태 바꾸기"를 누를 수 없고 안내도 없다', async () => {
    const { sheet } = await openSheet('24기 박준하');
    expect(apply(sheet)).toBeDisabled();
    expect(within(sheet).queryByTestId('status-hint')).not.toBeInTheDocument();
  });

  it('선택에서 필수로 바꾸려 하면 "참여로 투표했다면 투표가 지워지고 자리가 하나 나요"를 알려 준다', async () => {
    const { sheet } = await openSheet('23기 김서연');
    fireEvent.click(option(sheet, '필수'));
    expect(option(sheet, '필수')).toHaveAttribute('aria-current', 'true');
    expect(within(sheet).getByTestId('status-hint')).toHaveTextContent(
      '참여로 투표했다면 투표가 지워지고 자리가 하나 나요',
    );
    expect(apply(sheet)).toBeEnabled();
  });

  it('필수에서 선택으로 바꾸려 하면 "투표 전으로 시작해요. 마감이 지났으면 투표할 수 없어요"를 알려 준다', async () => {
    const { sheet } = await openSheet('24기 박준하');
    fireEvent.click(option(sheet, '선택'));
    expect(within(sheet).getByTestId('status-hint')).toHaveTextContent(
      '투표 전으로 시작해요. 마감이 지났으면 투표할 수 없어요',
    );
  });

  it('원래 상태로 되돌리면 안내가 사라지고 버튼이 다시 막힌다', async () => {
    const { sheet } = await openSheet('24기 박준하');
    fireEvent.click(option(sheet, '선택'));
    fireEvent.click(option(sheet, '필수'));
    expect(within(sheet).queryByTestId('status-hint')).not.toBeInTheDocument();
    expect(apply(sheet)).toBeDisabled();
  });

  it('투표 없는 일정(필수에서 제외로)에는 안내가 없다', async () => {
    const { sheet } = await openSheet(
      '24기 박준하',
      { votingEnabled: false, voteDeadline: null, capacity: null },
      { participants: [{ accountId: 42, name: '박준하', generation: 24, status: 'REQUIRED', vote: null }] },
    );
    fireEvent.click(option(sheet, '제외'));
    expect(within(sheet).queryByTestId('status-hint')).not.toBeInTheDocument();
    expect(apply(sheet)).toBeEnabled();
  });

  it('바꾸면 그 사람에게 상태를 보내고, 시트를 닫고, 토스트를 띄우고, 행이 새 묶음으로 옮겨 간다', async () => {
    const { sheet, api } = await openSheet('23기 김서연');
    fireEvent.click(option(sheet, '필수'));
    fireEvent.click(apply(sheet));
    await waitFor(() => expect(api.patched).toEqual([{ accountId: 50, body: { status: 'REQUIRED' } }]));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '23기 김서연' })).not.toBeInTheDocument());
    expect(await screen.findByText('참여 상태를 바꿨어요')).toBeInTheDocument();
    await waitFor(() => expect(rowsOf('필수')).toEqual(['24기 박준하', '23기 김서연']));
    expect(hasGroup('참여')).toBe(false);
  });

  it('바꾼 뒤 일정 상세와 목록의 인원이 새로 읽히도록 표시한다', async () => {
    const { sheet, queryClient } = await openSheet('23기 김서연');
    fireEvent.click(option(sheet, '필수'));
    fireEvent.click(apply(sheet));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '23기 김서연' })).not.toBeInTheDocument());
    expect(queryClient.getQueryState(['schedules', 12])?.isInvalidated).toBe(true);
  });

  it('보내는 동안 버튼은 요청 중 표시이고 다시 누를 수 없다', async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { sheet, api } = await openSheet(
      '24기 박준하',
      {},
      {
        patchResponse: () => gate.then(() => HttpResponse.json({ code: 'X' }, { status: 503 })) as unknown as Response,
      },
    );
    fireEvent.click(option(sheet, '선택'));
    fireEvent.click(apply(sheet));
    fireEvent.click(apply(sheet));
    await waitFor(() => expect(apply(sheet)).toHaveAttribute('aria-busy', 'true'));
    expect(api.patched).toHaveLength(1);
    release();
  });

  it('"닫기"로 닫으면 아무것도 보내지 않고, 다시 열면 지금 상태로 돌아가 있다', async () => {
    const { sheet, api } = await openSheet('24기 박준하');
    fireEvent.click(option(sheet, '선택'));
    fireEvent.click(within(sheet).getByRole('button', { name: '닫기' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.patched).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: /24기 박준하/ }));
    const reopened = await screen.findByRole('dialog', { name: '24기 박준하' });
    expect(option(reopened, '필수')).toHaveAttribute('aria-current', 'true');
  });
});

describe('상태 바꾸기가 거절되면', () => {
  async function failWith(code: string, status: number) {
    const opened = await (async () => {
      const result = await openParticipants({}, { patchResponse: () => HttpResponse.json({ code }, { status }) });
      fireEvent.click(screen.getByRole('button', { name: /24기 박준하/ }));
      const sheet = await screen.findByRole('dialog', { name: '24기 박준하' });
      return { ...result, sheet };
    })();
    fireEvent.click(within(opened.sheet).getByRole('button', { name: '선택' }));
    fireEvent.click(within(opened.sheet).getByRole('button', { name: '상태 바꾸기' }));
    return opened;
  }

  it('SCHEDULE_ENDED는 시트 안 버튼 위에 "끝난 일정은 바꿀 수 없어요"를 보여 준다', async () => {
    const { sheet } = await failWith('SCHEDULE_ENDED', 409);
    expect(await within(sheet).findByRole('alert')).toHaveTextContent('끝난 일정은 바꿀 수 없어요');
  });

  it.each([
    ['INVALID_STATUS', 400],
    ['PARTICIPANT_NOT_FOUND', 404],
  ])('%s는 시트를 닫고 목록을 다시 불러온다', async (code, status) => {
    const { api } = await failWith(code, status);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(api.listCalls).toBe(2));
  });

  it('403은 시트 안 버튼 위에 "이 일을 할 권한이 없어요"를 보여 주고 시트를 닫지 않는다', async () => {
    const { sheet } = await failWith('NOT_TEAM_LEADER', 403);
    expect(await within(sheet).findByRole('alert')).toHaveTextContent('이 일을 할 권한이 없어요');
    expect(screen.getByRole('dialog', { name: '24기 박준하' })).toBeInTheDocument();
  });

  it('그 밖의 오류(503)는 시트 안 버튼 위에 공통 문구를 보여 주고 고른 값은 그대로다', async () => {
    const { sheet } = await failWith('SERVER_BUSY', 503);
    expect(await within(sheet).findByRole('alert')).toHaveTextContent('지금 사용하는 사람이 많아요');
    expect(within(sheet).getByRole('button', { name: '선택' })).toHaveAttribute('aria-current', 'true');
  });
});

describe('상태 화면', () => {
  it('처음 불러오는 중에는 뼈대 화면이다', async () => {
    server.use(refreshOk);
    performanceServer();
    scheduleServer({ myRole: 'LEADER' });
    participantServer({ listResponse: () => new Promise<Response>(() => {}) as unknown as Response });
    openApp('/teams/7/schedules/12/participants');
    expect(await screen.findByRole('status', { name: '불러오는 중' })).toBeInTheDocument();
  });

  it('참여자를 불러오지 못하면 "불러오지 못했어요"와 "다시 불러오기"이고, 누르면 다시 읽는다', async () => {
    server.use(refreshOk);
    performanceServer();
    scheduleServer({ myRole: 'LEADER' });
    let fail = true;
    const api = participantServer({
      listResponse: () => (fail ? HttpResponse.json({ code: 'X' }, { status: 500 }) : HttpResponse.json(PARTICIPANTS)),
    });
    openApp('/teams/7/schedules/12/participants');
    expect(await screen.findByRole('heading', { name: '불러오지 못했어요' })).toBeInTheDocument();
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: '다시 불러오기' }));
    expect(await screen.findByRole('region', { name: /^필수/ })).toBeInTheDocument();
    expect(api.listCalls).toBeGreaterThanOrEqual(2);
  });

  it('없거나 볼 수 없는 일정(404)이면 "찾을 수 없는 일정이에요"와 "일정 목록으로"이다', async () => {
    server.use(refreshOk);
    performanceServer();
    scheduleServer({ detailResponse: () => HttpResponse.json({ code: 'SCHEDULE_NOT_FOUND' }, { status: 404 }) });
    participantServer({ listResponse: () => HttpResponse.json({ code: 'SCHEDULE_NOT_FOUND' }, { status: 404 }) });
    openApp('/teams/7/schedules/12/participants');
    expect(await screen.findByRole('heading', { name: '찾을 수 없는 일정이에요' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '일정 목록으로' })).toHaveAttribute('href', '/teams/7/schedules');
  });

  it('주소의 팀과 일정의 팀이 다르면 "찾을 수 없는 일정이에요"이다', async () => {
    server.use(refreshOk);
    performanceServer();
    scheduleServer({ detail: scheduleDetail({ teamId: 8 }) });
    participantServer();
    openApp('/teams/7/schedules/12/participants');
    expect(await screen.findByRole('heading', { name: '찾을 수 없는 일정이에요' })).toBeInTheDocument();
  });
});
