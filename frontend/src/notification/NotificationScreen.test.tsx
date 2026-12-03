import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeIntersection } from '../test/intersectionObserver';
import {
  manyNotifications,
  notification,
  notificationServer,
  NOTIFICATIONS,
  type FakeNotification,
  type NotificationServerOptions,
} from '../test/notificationApi';
import { openApp, refreshOk, teamsOk } from '../test/openApp';
import { server } from '../test/server';

// 11_Notification_spec.md 화면 섹션의 "알림함", "알림 문구", "하나 지우기와 비우기", "더 불러오기", "상태별 화면"
// 기준 시각은 한국 시간 11월 27일 14:00. 기본 알림함(NOTIFICATIONS)은 오늘 둘(43, 42), 어제 하나(41)다

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-27T05:00:00Z'));
});
afterEach(() => vi.useRealTimers());

async function openInbox(options: NotificationServerOptions = {}) {
  server.use(refreshOk, teamsOk);
  const api = notificationServer(options);
  const app = openApp('/notifications');
  return { ...app, api };
}

async function openWithRows(options: NotificationServerOptions = {}) {
  const opened = await openInbox(options);
  await screen.findAllByTestId('notification');
  return opened;
}

const rows = () => screen.getAllByTestId('notification');
const textOf = (row: HTMLElement) => within(row).getByTestId('notification-text');
const metaOf = (row: HTMLElement) => within(row).getByTestId('notification-meta');

describe('모양', () => {
  it('제목 "알림"과 위험 글자 버튼 "비우기"가 있다. 알림함은 회색 바탕 화면이다', async () => {
    await openWithRows();
    expect(screen.getByTestId('screen-notifications')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: '알림' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '비우기' })).toHaveAttribute('data-variant', 'danger');
  });

  it('날짜마다 묶음 머리글(오늘, 어제, 11월 24일)과 흰 묶음 하나를 두고, 최신순으로 그 안에 행을 둔다', async () => {
    await openWithRows({
      items: [
        notification(5),
        notification(4, { createdAt: '2026-11-27T02:00:00Z' }),
        notification(3, { createdAt: '2026-11-26T11:00:00Z' }),
        notification(2, { createdAt: '2026-11-24T01:00:00Z' }),
      ],
    });
    const headings = screen.getAllByRole('heading', { level: 2 }).map((node) => node.textContent);
    expect(headings).toEqual(['오늘', '어제', '11월 24일']);
    const groups = screen.getAllByTestId('notification-group');
    expect(groups.map((group) => within(group).getAllByTestId('notification').length)).toEqual([2, 1, 1]);
    expect(rows().map((row) => row.dataset.seq)).toEqual(['5', '4', '3', '2']);
  });

  it('날짜는 한국 시간으로 본다(UTC로는 어제 15시 이후가 한국에서는 오늘이다)', async () => {
    await openWithRows({ items: [notification(2, { createdAt: '2026-11-26T15:30:00Z' })] });
    expect(screen.getByRole('heading', { level: 2, name: '오늘' })).toBeInTheDocument();
  });

  it('행의 첫 줄은 "팀 이름 · 한 사람 이름 · 지난 시각"이다', async () => {
    await openWithRows();
    expect(metaOf(rows()[0]!)).toHaveTextContent('블랙홀 · 김서연 · 1시간 전');
    expect(metaOf(rows()[2]!)).toHaveTextContent('블랙홀 · 김서연 · 어제');
  });

  it('한 사람(actor)이 없으면 그 칸을 뺀다', async () => {
    await openWithRows({ items: [notification(2, { actor: null })] });
    expect(metaOf(rows()[0]!).textContent).toBe('블랙홀 · 1시간 전');
  });

  it('읽음 표시와 꺾쇠는 없고, 행은 링크나 버튼이 아니다(지우기 버튼만 있다)', async () => {
    await openWithRows();
    expect(screen.queryByTestId('unread-dot')).not.toBeInTheDocument();
    expect(screen.queryByTestId('row-chevron')).not.toBeInTheDocument();
    for (const row of rows()) {
      expect(within(row).queryByRole('link')).not.toBeInTheDocument();
      expect(
        within(row)
          .getAllByRole('button')
          .map((button) => button.getAttribute('aria-label')),
      ).toEqual(['알림 지우기']);
    }
  });
});

describe('알림 문구와 종류 아이콘', () => {
  const schedule = { type: 'SCHEDULE', id: 55, name: '정기 연습', deleted: false };
  const performance = { type: 'PERFORMANCE', id: 3, name: '2026 정기공연', deleted: false };
  const cases: [string, FakeNotification, string, string | null, string][] = [
    [
      'SCHEDULE_CREATED',
      notification(1, { type: 'SCHEDULE_CREATED' }),
      '정기 연습 일정이 등록됐어요',
      '정기 연습',
      'schedule',
    ],
    [
      'SCHEDULE_UPDATED',
      notification(1, { type: 'SCHEDULE_UPDATED' }),
      '정기 연습 일정이 바뀌었어요',
      '정기 연습',
      'schedule',
    ],
    [
      'SCHEDULE_DELETED(지울 때의 제목을 굵게)',
      notification(1, { type: 'SCHEDULE_DELETED', target: { ...schedule, name: '지운 연습', deleted: true } }),
      '지운 연습 일정이 삭제됐어요',
      '지운 연습',
      'schedule',
    ],
    [
      'SCHEDULE_PARTICIPANT_STATUS_CHANGED REQUIRED',
      notification(1, { type: 'SCHEDULE_PARTICIPANT_STATUS_CHANGED', detail: { status: 'REQUIRED' } }),
      '정기 연습 일정의 내 참여 상태가 필수로 바뀌었어요',
      '정기 연습',
      'schedule',
    ],
    [
      'SCHEDULE_PARTICIPANT_STATUS_CHANGED OPTIONAL',
      notification(1, { type: 'SCHEDULE_PARTICIPANT_STATUS_CHANGED', detail: { status: 'OPTIONAL' } }),
      '정기 연습 일정의 내 참여 상태가 선택으로 바뀌었어요',
      '정기 연습',
      'schedule',
    ],
    [
      'SCHEDULE_PARTICIPANT_STATUS_CHANGED EXCLUDED',
      notification(1, { type: 'SCHEDULE_PARTICIPANT_STATUS_CHANGED', detail: { status: 'EXCLUDED' } }),
      '정기 연습 일정의 내 참여 상태가 제외로 바뀌었어요',
      '정기 연습',
      'schedule',
    ],
    [
      'TEAM_JOIN_REQUESTED(요청한 사람 이름, 이름 바로 뒤에 "님")',
      notification(1, {
        type: 'TEAM_JOIN_REQUESTED',
        actor: { accountId: 61, name: '최민수' },
        target: { type: 'JOIN_REQUEST', id: 5, name: null, deleted: false },
      }),
      '최민수님이 입장을 요청했어요',
      '최민수',
      'team',
    ],
    [
      'TEAM_JOIN_APPROVED',
      notification(1, {
        type: 'TEAM_JOIN_APPROVED',
        target: { type: 'TEAM', id: 7, name: '블랙홀', deleted: false },
      }),
      '블랙홀 입장 요청이 승인됐어요',
      '블랙홀',
      'team',
    ],
    [
      'TEAM_JOIN_REJECTED(팀 이름은 team.name)',
      notification(1, {
        type: 'TEAM_JOIN_REJECTED',
        target: { type: 'JOIN_REQUEST', id: 5, name: null, deleted: false },
      }),
      '블랙홀 입장 요청이 거절됐어요',
      '블랙홀',
      'team',
    ],
    [
      'PERFORMANCE_MEMBER_ADDED',
      notification(1, { type: 'PERFORMANCE_MEMBER_ADDED', target: performance }),
      '2026 정기공연 공연 명단에 추가됐어요',
      '2026 정기공연',
      'performance',
    ],
    [
      'PERFORMANCE_DIRECTOR_ASSIGNED',
      notification(1, { type: 'PERFORMANCE_DIRECTOR_ASSIGNED', target: performance }),
      '2026 정기공연 공연의 디렉터로 지정됐어요',
      '2026 정기공연',
      'performance',
    ],
  ];

  it.each(cases)('%s', async (_name, item, text, bold, kind) => {
    await openWithRows({ items: [item] });
    const row = rows()[0]!;
    expect(textOf(row).textContent).toBe(text);
    const strong = textOf(row).querySelector('strong');
    expect(strong?.textContent).toBe(bold);
    expect(row).toHaveAttribute('data-kind', kind);
    expect(within(row).getByTestId('kind-icon')).toBeInTheDocument();
  });

  it('가리키는 일정이 지금 없으면 이름을 쓰지 않고 굵게 쓰지도 않는다("삭제된 일정이 바뀌었어요")', async () => {
    await openWithRows({
      items: [
        notification(2, {
          type: 'SCHEDULE_UPDATED',
          target: { type: 'SCHEDULE', id: 55, name: null, deleted: true },
        }),
      ],
    });
    expect(textOf(rows()[0]!).textContent).toBe('삭제된 일정이 바뀌었어요');
    expect(textOf(rows()[0]!).querySelector('strong')).toBeNull();
  });

  it('참여 상태 알림도 일정이 없으면 "삭제된 일정의 내 참여 상태가 필수로 바뀌었어요"로 쓴다', async () => {
    await openWithRows({
      items: [
        notification(2, {
          type: 'SCHEDULE_PARTICIPANT_STATUS_CHANGED',
          detail: { status: 'REQUIRED' },
          target: { type: 'SCHEDULE', id: 55, name: null, deleted: true },
        }),
      ],
    });
    expect(textOf(rows()[0]!).textContent).toBe('삭제된 일정의 내 참여 상태가 필수로 바뀌었어요');
  });

  it('화면이 모르는 type은 종 모양 알림 아이콘과 "새 알림이 있어요"를 보여 준다', async () => {
    await openWithRows({
      items: [
        notification(2, { type: 'SURVEY_CREATED', target: { type: 'SURVEY', id: 1, name: '설문', deleted: false } }),
      ],
    });
    expect(textOf(rows()[0]!).textContent).toBe('새 알림이 있어요');
    expect(rows()[0]).toHaveAttribute('data-kind', 'unknown');
  });
});

describe('하나 지우기', () => {
  const removeOf = (row: HTMLElement) => within(row).getByRole('button', { name: '알림 지우기' });

  it('확인 없이 바로 목록에서 빼고, 그 알림의 id로 지우기를 부른다', async () => {
    const { api } = await openWithRows();
    fireEvent.click(removeOf(rows()[1]!));
    await waitFor(() => expect(rows()).toHaveLength(2));
    expect(rows().map((row) => row.dataset.seq)).toEqual(['43', '41']);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    await waitFor(() => expect(api.deleted).toEqual([942]));
  });

  it('요청이 끝나기를 기다리지 않고 바로 뺀다', async () => {
    await openWithRows({ deleteResponse: () => new Promise<Response>(() => {}) });
    fireEvent.click(removeOf(rows()[0]!));
    await waitFor(() => expect(rows()).toHaveLength(2));
  });

  it('그날의 마지막 알림을 지우면 그 날짜 머리글과 묶음도 없어진다', async () => {
    await openWithRows();
    fireEvent.click(removeOf(rows()[2]!));
    await waitFor(() => expect(screen.queryByRole('heading', { level: 2, name: '어제' })).not.toBeInTheDocument());
    expect(screen.getAllByTestId('notification-group')).toHaveLength(1);
  });

  it('실패하면 되돌려 놓고 토스트 "알림을 지우지 못했어요"를 띄운다', async () => {
    await openWithRows({ deleteResponse: () => HttpResponse.json({ code: 'X' }, { status: 500 }) });
    fireEvent.click(removeOf(rows()[0]!));
    expect(await screen.findByText('알림을 지우지 못했어요')).toBeInTheDocument();
    await waitFor(() => expect(rows().map((row) => row.dataset.seq)).toEqual(['43', '42', '41']));
  });

  it('이미 지워진 알림(404)은 성공으로 본다: 되돌리지 않고 토스트도 없다', async () => {
    await openWithRows({
      deleteResponse: () => HttpResponse.json({ code: 'NOTIFICATION_NOT_FOUND' }, { status: 404 }),
    });
    fireEvent.click(removeOf(rows()[0]!));
    await waitFor(() => expect(rows()).toHaveLength(2));
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(rows()).toHaveLength(2);
    expect(screen.queryByText('알림을 지우지 못했어요')).not.toBeInTheDocument();
  });

  it('마지막 알림을 지우면 빈 상태가 된다', async () => {
    await openWithRows({ items: [notification(2)] });
    fireEvent.click(removeOf(rows()[0]!));
    expect(await screen.findByRole('heading', { name: '알림이 없어요' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '비우기' })).not.toBeInTheDocument();
  });
});

describe('비우기', () => {
  const openDialog = async () => {
    fireEvent.click(screen.getByRole('button', { name: '비우기' }));
    return screen.findByRole('alertdialog', { name: '알림함을 비울까요?' });
  };

  it('확인 대화상자를 띄운다: 설명 "모든 팀의 알림이 지워지고 되돌릴 수 없어요", 버튼 "취소"와 "비우기"', async () => {
    await openWithRows();
    const dialog = await openDialog();
    expect(within(dialog).getByText('모든 팀의 알림이 지워지고 되돌릴 수 없어요')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: '취소' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: '비우기' })).toBeInTheDocument();
  });

  it('"취소"하면 아무것도 지우지 않는다', async () => {
    const { api } = await openWithRows();
    const dialog = await openDialog();
    fireEvent.click(within(dialog).getByRole('button', { name: '취소' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(api.cleared).toEqual([]);
    expect(rows()).toHaveLength(3);
  });

  it('화면에 보인 맨 위 순번까지 지운다. 화면에서도 모두 빼고 토스트 "알림함을 비웠어요"를 띄운다', async () => {
    const { api } = await openWithRows();
    const dialog = await openDialog();
    fireEvent.click(within(dialog).getByRole('button', { name: '비우기' }));
    expect(await screen.findByText('알림함을 비웠어요')).toBeInTheDocument();
    expect(api.cleared).toEqual([43]);
    expect(screen.queryAllByTestId('notification')).toHaveLength(0);
    expect(screen.getByRole('heading', { name: '알림이 없어요' })).toBeInTheDocument();
  });

  it('실패하면 대화상자를 닫고 공통 문구 토스트를 띄운다. 목록은 그대로다', async () => {
    await openWithRows({ clearResponse: () => HttpResponse.json({ code: 'X' }, { status: 500 }) });
    const dialog = await openDialog();
    fireEvent.click(within(dialog).getByRole('button', { name: '비우기' }));
    expect(await screen.findByText('문제가 생겨 처리하지 못했어요. 다시 시도해 주세요')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(rows()).toHaveLength(3);
  });
});

describe('더 불러오기(20개씩, 커서)', () => {
  beforeEach(() => FakeIntersection.install());

  it('처음에는 20개만 보이고, 목록 끝에 닿으면 nextCursor로 다음 알림을 이어 붙인다', async () => {
    const { api } = await openWithRows({ items: manyNotifications(25) });
    expect(rows()).toHaveLength(20);
    FakeIntersection.reachEnd();
    await waitFor(() => expect(rows()).toHaveLength(25));
    expect(api.listCalls).toEqual([{ cursor: null }, { cursor: '6' }]);
    expect(rows()[24]).toHaveAttribute('data-seq', '1');
  });

  it('불러오는 동안 목록 끝에 작은 스피너를 둔다', async () => {
    await openWithRows({
      items: manyNotifications(25),
      listResponse: (call) => (call === 1 ? new Promise<Response>(() => {}) : undefined),
    });
    expect(screen.queryByTestId('spinner')).not.toBeInTheDocument();
    FakeIntersection.reachEnd();
    expect(await screen.findByTestId('spinner')).toBeInTheDocument();
  });

  it('다음 페이지가 없으면(nextCursor가 null) 더 부르지 않는다', async () => {
    const { api } = await openWithRows({ items: manyNotifications(20) });
    FakeIntersection.reachEnd();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(api.listCalls).toHaveLength(1);
  });

  it('더 불러오지 못하면 위의 알림은 두고 "더 불러오지 못했어요"와 작은 보조 버튼 "다시 불러오기"를 보여 준다. 누르면 이어 붙인다', async () => {
    let failing = true;
    await openWithRows({
      items: manyNotifications(25),
      listResponse: (call) => (call >= 1 && failing ? HttpResponse.json({ code: 'X' }, { status: 500 }) : undefined),
    });
    FakeIntersection.reachEnd();
    expect(await screen.findByText('더 불러오지 못했어요')).toBeInTheDocument();
    expect(rows()).toHaveLength(20);
    const retry = screen.getByRole('button', { name: '다시 불러오기' });
    expect(retry).toHaveAttribute('data-variant', 'secondary');
    expect(retry).toHaveAttribute('data-size', 'small');
    failing = false;
    fireEvent.click(retry);
    await waitFor(() => expect(rows()).toHaveLength(25));
  });
});

describe('상태 화면', () => {
  it('처음 불러오는 동안 뼈대 화면(상태 "불러오는 중")을 보여 준다', async () => {
    vi.useRealTimers();
    await openInbox({ listResponse: () => new Promise<Response>(() => {}) });
    expect(await screen.findByRole('status', { name: /불러오는 중/ }, { timeout: 3_000 })).toBeInTheDocument();
  });

  it('알림이 없으면 "알림이 없어요"와 안내를 보여 주고 "비우기"를 숨긴다', async () => {
    await openInbox({ items: [] });
    expect(await screen.findByRole('heading', { name: '알림이 없어요' })).toBeInTheDocument();
    expect(screen.getByText('일정이나 공연에 바뀐 것이 생기면 여기에 알려 드려요')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '비우기' })).not.toBeInTheDocument();
  });

  it('불러오지 못하면 "불러오지 못했어요"와 "다시 불러오기"를 보여 주고, 누르면 채운다', async () => {
    let failing = true;
    await openInbox({
      listResponse: () => (failing ? HttpResponse.json({ code: 'X' }, { status: 500 }) : undefined),
    });
    const retry = await screen.findByRole('button', { name: '다시 불러오기' });
    expect(screen.getByRole('heading', { name: '불러오지 못했어요' })).toBeInTheDocument();
    failing = false;
    fireEvent.click(retry);
    await waitFor(() => expect(rows()).toHaveLength(3));
  });
});

describe('알림함을 열었다 알리기', () => {
  it('첫 목록을 받으면 화면에 보인 맨 위 순번을 보낸다', async () => {
    const { api } = await openWithRows();
    await waitFor(() => expect(api.opened).toEqual([43]));
    expect(NOTIFICATIONS[0]!.seq).toBe(43);
  });

  it('알림이 없으면 0을 보낸다', async () => {
    const { api } = await openInbox({ items: [] });
    await waitFor(() => expect(api.opened).toEqual([0]));
  });
});
