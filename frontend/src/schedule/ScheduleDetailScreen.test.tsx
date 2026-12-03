import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openApp, refreshOk } from '../test/openApp';
import {
  ROOM,
  scheduleDetail,
  scheduleServer,
  type FakeScheduleDetail,
  type ScheduleServerOptions,
} from '../test/scheduleApi';
import { server } from '../test/server';

// 03_Schedule_spec.md 화면 섹션의 "일정 상세", "상태별 화면". DESIGN.md 6번 "정보 행", "화면 바탕과 묶음 영역"
// 기준 시각: 한국 시간 11월 27일(금) 14:00. 투표 묶음은 ScheduleVote.test.tsx에서 다룬다

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-27T05:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function openDetail(patch: Partial<FakeScheduleDetail> = {}, options: ScheduleServerOptions = {}) {
  server.use(refreshOk);
  const api = scheduleServer({ detail: scheduleDetail(patch), ...options });
  const app = openApp('/teams/7/schedules/12');
  await screen.findByRole('heading', { level: 1, name: patch.title ?? '정기 연습' });
  return { ...app, api };
}

const info = () => screen.getByRole('region', { name: '정보' });
/** 정보 행의 값(dd) */
const valueOf = (label: string) =>
  within(info()).getByText(label, { selector: 'dt' }).nextElementSibling as HTMLElement;
const hasRow = (label: string) => within(info()).queryByText(label, { selector: 'dt' }) !== null;

describe('머리', () => {
  it('묶음 밖에 "팀 이름 · 11월 28일 (토)"와 제목(큰 제목)을 보여 준다', async () => {
    await openDetail();
    expect(screen.getByTestId('screen-schedule-detail')).toBeInTheDocument();
    expect(screen.getByTestId('schedule-head-meta')).toHaveTextContent('블랙홀 · 11월 28일 (토)');
  });

  it('필수 참여자면 제목 아래에 "필수 참여" 칩, 제외된 사람이면 "제외됨" 칩이 있다. 선택 참여자는 칩이 없다', async () => {
    await openDetail({ myStatus: 'REQUIRED' });
    expect(screen.getByTestId('role-chip')).toHaveTextContent('필수 참여');
  });

  it('제외된 사람', async () => {
    await openDetail({ myStatus: 'EXCLUDED', votingEnabled: false, voteDeadline: null, capacity: null });
    expect(screen.getByTestId('role-chip')).toHaveTextContent('제외됨');
  });

  it('선택 참여자', async () => {
    await openDetail();
    expect(screen.queryByTestId('role-chip')).not.toBeInTheDocument();
  });

  it('상단 바에 뒤로가 있다', async () => {
    await openDetail();
    expect(screen.getByRole('button', { name: '뒤로' })).toBeInTheDocument();
  });
});

describe('묶음 구성', () => {
  it('투표를 받고 내가 선택 참여자면 묶음이 "참여 투표", "정보", "참여자" 순서다', async () => {
    await openDetail();
    const vote = screen.getByRole('region', { name: /참여 투표/ });
    const participants = screen.getByTestId('participants-row').closest('section')!;
    expect(vote.compareDocumentPosition(info()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(info().compareDocumentPosition(participants) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it.each([
    ['필수 참여자', { myStatus: 'REQUIRED' as const }],
    ['제외된 사람', { myStatus: 'EXCLUDED' as const, votingEnabled: false, voteDeadline: null, capacity: null }],
    ['투표를 받지 않는 일정', { votingEnabled: false, voteDeadline: null, capacity: null }],
  ])('%s에게는 참여 투표 묶음이 없다', async (_name, patch) => {
    await openDetail(patch);
    expect(screen.queryByRole('region', { name: /참여 투표/ })).not.toBeInTheDocument();
  });

  it('묶음은 흰 묶음이다', async () => {
    await openDetail();
    expect(info().closest('[data-tone="white"]')).toBe(info());
  });
});

describe('정보 묶음', () => {
  it('시간: "오후 7:00 ~ 9:00 · 2시간"', async () => {
    await openDetail();
    expect(valueOf('시간')).toHaveTextContent('오후 7:00 ~ 9:00 · 2시간');
  });

  it('날짜가 바뀌는 시간은 시간 범위 표기를 따른다', async () => {
    await openDetail({ startAt: '2026-11-28T13:00:00Z', endAt: '2026-11-28T17:00:00Z', durationMinutes: 240 });
    expect(valueOf('시간')).toHaveTextContent('11월 28일 (토) 오후 10:00 ~ 11월 29일 (일) 오전 2:00 · 4시간');
  });

  it('장소: "연습실 이름 · 대관비"와 그 아래 주소, 비밀번호, 메모, 연습실 메모', async () => {
    await openDetail();
    expect(valueOf('장소')).toHaveTextContent('합정 A룸 · 15,000원');
    expect(within(valueOf('장소')).getByTestId('place-address')).toHaveTextContent('서울 마포구 양화로 100');
    expect(valueOf('비밀번호')).toHaveTextContent('1234*');
    expect(valueOf('메모')).toHaveTextContent('물 챙기기');
    expect(valueOf('연습실 메모')).toHaveTextContent('엘리베이터 이용');
  });

  it('장소가 없으면 "장소 미정"이고 주소와 "지도에서 열기"가 없다', async () => {
    await openDetail({ practiceRoom: null });
    expect(valueOf('장소')).toHaveTextContent('장소 미정');
    expect(screen.queryByTestId('place-address')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '지도에서 열기' })).not.toBeInTheDocument();
    expect(hasRow('비밀번호')).toBe(false);
    expect(hasRow('연습실 메모')).toBe(false);
  });

  it('주소가 없으면 주소 줄과 "지도에서 열기"를 두지 않는다', async () => {
    await openDetail({ practiceRoom: { ...ROOM, address: null } });
    expect(screen.queryByTestId('place-address')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '지도에서 열기' })).not.toBeInTheDocument();
  });

  it('대관비가 없으면 연습실 이름만 쓴다', async () => {
    await openDetail({ practiceRoom: { ...ROOM, rentalFee: null } });
    expect(valueOf('장소')).toHaveTextContent(/^합정 A룸/);
    expect(valueOf('장소')).not.toHaveTextContent('원');
  });

  it('삭제한 연습실이면 이름 아래에 "목록에서 삭제된 연습실"을 보여 준다', async () => {
    await openDetail({ practiceRoom: { ...ROOM, deleted: true } });
    expect(valueOf('장소')).toHaveTextContent('목록에서 삭제된 연습실');
  });

  it('비밀번호, 메모, 연습실 메모는 있을 때만 행이 있다', async () => {
    await openDetail({ memo: null, practiceRoom: { ...ROOM, password: null, memo: null } });
    expect(hasRow('비밀번호')).toBe(false);
    expect(hasRow('메모')).toBe(false);
    expect(hasRow('연습실 메모')).toBe(false);
  });

  it('"지도에서 열기"는 주소로 카카오맵 검색을 새 창으로 연다', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    await openDetail();
    fireEvent.click(screen.getByRole('button', { name: '지도에서 열기' }));
    expect(open).toHaveBeenCalledWith(
      `https://map.kakao.com/link/search/${encodeURIComponent('서울 마포구 양화로 100')}`,
      '_blank',
      'noopener',
    );
  });

  it('"복사"는 비밀번호를 클립보드에 넣고 토스트 "비밀번호를 복사했어요"를 띄운다', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    await openDetail();
    fireEvent.click(screen.getByRole('button', { name: '복사' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('1234*'));
    expect(await screen.findByText('비밀번호를 복사했어요')).toBeInTheDocument();
  });

  it('복사하지 못하면 직접 복사하라고 안내한다', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'));
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    await openDetail();
    fireEvent.click(screen.getByRole('button', { name: '복사' }));
    expect(await screen.findByText(/복사하지 못했어요/)).toBeInTheDocument();
  });
});

describe('참여자 묶음', () => {
  it('투표 일정은 "필수 2명 · 투표로 참여 5명", 꺾쇠가 있고, 누르면 참여자 목록으로 간다', async () => {
    await openDetail();
    const row = screen.getByTestId('participants-row');
    expect(row).toHaveTextContent('필수 2명 · 투표로 참여 5명');
    expect(row).toHaveAttribute('href', '/teams/7/schedules/12/participants');
    expect(within(row).getByTestId('row-chevron')).toBeInTheDocument();
  });

  it('투표 없는 일정은 "필수 2명"이다', async () => {
    await openDetail({ votingEnabled: false, voteDeadline: null, capacity: null, confirmedCount: 0 });
    expect(screen.getByTestId('participants-row')).toHaveTextContent(/^필수 2명$/);
  });

  it('참여자 목록 API는 부르지 않는다(상세의 숫자를 쓴다)', async () => {
    const { api } = await openDetail();
    expect(api.calls.some((call) => call.includes('participants'))).toBe(false);
  });
});

describe('팀장의 더 보기', () => {
  async function openMenu(patch: Partial<FakeScheduleDetail> = {}) {
    const opened = await openDetail(patch, { myRole: 'LEADER' });
    fireEvent.click(await screen.findByRole('button', { name: '더 보기' }));
    const menu = await screen.findByRole('dialog', { name: '더 보기' });
    return { ...opened, menu };
  }

  it('팀원에게는 더 보기가 없다', async () => {
    await openDetail();
    expect(screen.queryByRole('button', { name: '더 보기' })).not.toBeInTheDocument();
  });

  it('메뉴는 "수정", 맨 아래 위험 색의 "삭제"다', async () => {
    const { menu } = await openMenu();
    const items = within(menu)
      .getAllByRole('button')
      .filter((button) => ['수정', '삭제'].includes(button.textContent ?? ''));
    expect(items.map((item) => item.textContent)).toEqual(['수정', '삭제']);
    expect(items[1]).toHaveAttribute('data-danger', 'true');
  });

  it('끝난 일정에는 "수정"이 없고 "삭제"만 있다', async () => {
    const { menu } = await openMenu({ status: 'DONE', votingClosed: true });
    expect(within(menu).queryByRole('button', { name: '수정' })).not.toBeInTheDocument();
    expect(within(menu).getByRole('button', { name: '삭제' })).toBeInTheDocument();
  });

  it('"수정"은 일정 수정 화면으로 간다', async () => {
    const { menu, router } = await openMenu();
    fireEvent.click(within(menu).getByRole('button', { name: '수정' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/teams/7/schedules/12/edit'));
  });

  it('"삭제"는 확인 대화상자(제목, 설명, "취소"와 "삭제")를 거친다', async () => {
    const { menu, api } = await openMenu();
    fireEvent.click(within(menu).getByRole('button', { name: '삭제' }));
    const dialog = await screen.findByRole('alertdialog', { name: '이 일정을 삭제할까요?' });
    expect(dialog).toHaveAccessibleDescription('참여자에게 삭제 알림이 가고, 되돌릴 수 없어요');
    expect(within(dialog).getByRole('button', { name: '삭제' })).toHaveAttribute('data-variant', 'danger');
    fireEvent.click(within(dialog).getByRole('button', { name: '취소' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(api.calls.some((call) => call.startsWith('DELETE'))).toBe(false);
  });

  it('삭제하면 일정 목록으로 가고 토스트 "일정을 삭제했어요"를 띄운다', async () => {
    const { menu, api, router } = await openMenu();
    fireEvent.click(within(menu).getByRole('button', { name: '삭제' }));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: '삭제' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/teams/7/schedules'));
    expect(await screen.findByText('일정을 삭제했어요')).toBeInTheDocument();
    expect(api.calls).toContain('DELETE /api/schedules/12');
  });

  it('이미 지워진 일정(404)이면 삭제된 것으로 보고 일정 목록으로 간다', async () => {
    const { menu, router } = await openMenu();
    server.use(
      http.delete('/api/schedules/12', () => HttpResponse.json({ code: 'SCHEDULE_NOT_FOUND' }, { status: 404 })),
    );
    fireEvent.click(within(menu).getByRole('button', { name: '삭제' }));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: '삭제' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/teams/7/schedules'));
  });

  it('삭제하지 못하면 대화상자를 닫고 토스트로 공통 문구를 띄우며 화면에 남는다', async () => {
    const { menu, router } = await openMenu();
    server.use(http.delete('/api/schedules/12', () => HttpResponse.json({ code: 'X' }, { status: 500 })));
    fireEvent.click(within(menu).getByRole('button', { name: '삭제' }));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: '삭제' }));
    expect(await screen.findByText('문제가 생겨 처리하지 못했어요. 다시 시도해 주세요')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(router.state.location.pathname).toBe('/teams/7/schedules/12');
  });
});

describe('상태 화면', () => {
  const missing = () => screen.findByRole('heading', { name: '찾을 수 없는 일정이에요' });

  it('없거나 볼 수 없는 일정(404)이면 "찾을 수 없는 일정이에요"와 "일정 목록으로"를 보여 준다', async () => {
    server.use(refreshOk);
    scheduleServer({
      detailResponse: () => HttpResponse.json({ code: 'SCHEDULE_NOT_FOUND' }, { status: 404 }),
    });
    openApp('/teams/7/schedules/12');
    expect(await missing()).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '일정 목록으로' })).toHaveAttribute('href', '/teams/7/schedules');
  });

  it('주소의 팀과 일정의 팀이 다르면 찾을 수 없는 일정이다', async () => {
    server.use(refreshOk);
    scheduleServer({ detail: scheduleDetail({ teamId: 9 }) });
    openApp('/teams/7/schedules/12');
    expect(await missing()).toBeInTheDocument();
    expect(screen.queryByTestId('participants-row')).not.toBeInTheDocument();
  });

  it('그 밖의 오류면 "불러오지 못했어요"와 "다시 불러오기"를 보여 주고, 누르면 채운다', async () => {
    let failing = true;
    server.use(refreshOk);
    scheduleServer({
      detailResponse: () =>
        failing ? HttpResponse.json({ code: 'X' }, { status: 500 }) : HttpResponse.json(scheduleDetail()),
    });
    openApp('/teams/7/schedules/12');
    expect(await screen.findByRole('heading', { name: '불러오지 못했어요' })).toBeInTheDocument();
    failing = false;
    fireEvent.click(screen.getByRole('button', { name: '다시 불러오기' }));
    expect(await screen.findByRole('heading', { level: 1, name: '정기 연습' })).toBeInTheDocument();
  });

  it('불러오는 동안은 뼈대 화면(상태 "불러오는 중")이다', async () => {
    vi.useRealTimers();
    server.use(refreshOk);
    scheduleServer({ detailResponse: () => new Promise<Response>(() => {}) as unknown as Response });
    openApp('/teams/7/schedules/12');
    expect(await screen.findByRole('status', { name: /불러오는 중/ }, { timeout: 3_000 })).toBeInTheDocument();
  });

  it('일정 상세는 한 번만 부른다', async () => {
    const { api } = await openDetail();
    expect(api.detailCalls).toBe(1);
    await act(async () => {});
  });
});
