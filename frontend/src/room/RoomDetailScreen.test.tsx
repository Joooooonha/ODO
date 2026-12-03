import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { openRoomScreen } from '../test/roomPage';
import { server } from '../test/server';
import { ROOM_DETAIL, type FakeRoomDetail, type RoomServerOptions } from '../test/scheduleApi';

// 03_Schedule_spec.md 화면 섹션의 "연습실 상세", "상태별 화면". DESIGN.md 6번 "정보 행", "화면 바탕과 묶음 영역"

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function open(
  patch: Partial<FakeRoomDetail> = {},
  myRole: 'LEADER' | 'MEMBER' = 'LEADER',
  rooms: RoomServerOptions = {},
) {
  return openRoomScreen('/teams/7/practice-rooms/3', {
    myRole,
    rooms: { detail: { ...ROOM_DETAIL, ...patch }, ...rooms },
    ready: () => screen.findByRole('heading', { level: 1, name: patch.name ?? '합정 A룸' }),
  });
}

const info = () => screen.getByRole('region', { name: '정보' });
const valueOf = (label: string) =>
  within(info()).getByText(label, { selector: 'dt' }).nextElementSibling as HTMLElement;
const hasRow = (label: string) => within(info()).queryByText(label, { selector: 'dt' }) !== null;

describe('화면', () => {
  it('상단 바에는 뒤로만 있고, 묶음 밖에 이름이 큰 제목이다', async () => {
    await open();
    expect(screen.getByTestId('screen-practice-room-detail')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '뒤로' })).toBeInTheDocument();
    const title = screen.getByRole('heading', { level: 1, name: '합정 A룸' });
    expect(info().contains(title)).toBe(false);
  });

  it('정보 묶음은 흰 묶음이고, 주소, 비밀번호, 대관비, 메모 순서로 있다', async () => {
    await open();
    expect(info()).toHaveAttribute('data-tone', 'white');
    const labels = within(info())
      .getAllByRole('term')
      .map((term) => term.textContent);
    expect(labels).toEqual(['주소', '비밀번호', '대관비', '메모']);
    expect(valueOf('주소')).toHaveTextContent('서울 마포구 양화로 100');
    expect(valueOf('비밀번호')).toHaveTextContent('1234*');
    expect(valueOf('대관비')).toHaveTextContent('15,000원');
    expect(valueOf('메모')).toHaveTextContent('정수기 있음');
  });

  it('없는 값의 행은 두지 않는다', async () => {
    await open({ address: null, password: null });
    for (const label of ['주소', '비밀번호']) expect(hasRow(label)).toBe(false);
    expect(hasRow('대관비')).toBe(true);
    expect(hasRow('메모')).toBe(true);
    expect(screen.queryByRole('button', { name: '지도에서 열기' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '복사' })).not.toBeInTheDocument();
  });

  it('보여 줄 값이 하나도 없으면 정보 묶음도 두지 않고 이름만 보인다', async () => {
    await open({ address: null, password: null, rentalFee: null, memo: null });
    expect(screen.queryByRole('region', { name: '정보' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: '합정 A룸' })).toBeInTheDocument();
  });

  it('대관비가 0원이면 "0원" 행을 둔다', async () => {
    await open({ rentalFee: 0 });
    expect(valueOf('대관비')).toHaveTextContent('0원');
  });
});

describe('주소와 비밀번호', () => {
  it('"지도에서 열기"는 주소로 네이버 지도 검색을 새 창으로 연다', async () => {
    const open_ = vi.spyOn(window, 'open').mockReturnValue(null);
    await open();
    fireEvent.click(screen.getByRole('button', { name: '지도에서 열기' }));
    expect(open_).toHaveBeenCalledWith(
      `https://map.naver.com/p/search/${encodeURIComponent('서울 마포구 양화로 100')}`,
      '_blank',
      'noopener',
    );
  });

  it('"복사"는 비밀번호를 클립보드에 넣고 토스트 "비밀번호를 복사했어요"를 띄운다', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    await open();
    fireEvent.click(screen.getByRole('button', { name: '복사' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('1234*'));
    expect(await screen.findByText('비밀번호를 복사했어요')).toBeInTheDocument();
  });

  it('복사하지 못하면 직접 복사하라고 안내한다', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'));
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    await open();
    fireEvent.click(screen.getByRole('button', { name: '복사' }));
    expect(await screen.findByText(/복사하지 못했어요/)).toBeInTheDocument();
  });

  it('메모의 줄바꿈은 그대로 보여 준다', async () => {
    await open({ memo: '정수기 있음\n주차 불가' });
    expect(valueOf('메모')).toHaveAttribute('data-multiline', 'true');
  });
});

describe('팀장의 더 보기', () => {
  async function openMenu() {
    const opened = await open();
    fireEvent.click(await screen.findByRole('button', { name: '더 보기' }));
    const menu = await screen.findByRole('dialog', { name: '더 보기' });
    return { ...opened, menu };
  }

  it('팀원에게는 더 보기가 없다', async () => {
    await open({}, 'MEMBER');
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

  it('"수정"은 연습실 수정 화면으로 간다', async () => {
    const { menu, router } = await openMenu();
    fireEvent.click(within(menu).getByRole('button', { name: '수정' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/teams/7/practice-rooms/3/edit'));
  });

  it('"삭제"는 확인 대화상자를 거치고, 취소하면 아무것도 지우지 않는다', async () => {
    const { menu, api } = await openMenu();
    fireEvent.click(within(menu).getByRole('button', { name: '삭제' }));
    const dialog = await screen.findByRole('alertdialog', { name: '이 연습실을 삭제할까요?' });
    expect(dialog).toHaveTextContent('목록과 새 일정에서 사라져요. 이 연습실을 쓴 일정에서는 계속 보여요');
    fireEvent.click(within(dialog).getByRole('button', { name: '취소' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(api.deleted).toEqual([]);
  });

  it('확인하면 지우고, 연습실 목록으로 가고, 토스트 "연습실을 삭제했어요"를 띄운다', async () => {
    const { menu, api, router } = await openMenu();
    fireEvent.click(within(menu).getByRole('button', { name: '삭제' }));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: '삭제' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/teams/7/practice-rooms'));
    expect(api.deleted).toEqual([3]);
    expect(await screen.findByText('연습실을 삭제했어요')).toBeInTheDocument();
    // 목록 화면이 새로 읽는다
    await waitFor(() => expect(api.listCalls).toBeGreaterThanOrEqual(1));
  });

  it('이미 지워진 연습실(404)이면 삭제된 것으로 보고 목록으로 간다', async () => {
    const { menu, router } = await openMenu();
    server.use(
      http.delete('/api/practice-rooms/3', () =>
        HttpResponse.json({ code: 'PRACTICE_ROOM_NOT_FOUND' }, { status: 404 }),
      ),
    );
    fireEvent.click(within(menu).getByRole('button', { name: '삭제' }));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: '삭제' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/teams/7/practice-rooms'));
  });

  it('삭제하지 못하면 대화상자를 닫고 토스트로 공통 문구를 띄우며 화면에 남는다', async () => {
    const { menu, router } = await openMenu();
    server.use(http.delete('/api/practice-rooms/3', () => HttpResponse.json({ code: 'X' }, { status: 500 })));
    fireEvent.click(within(menu).getByRole('button', { name: '삭제' }));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: '삭제' }));
    expect(await screen.findByText('문제가 생겨 처리하지 못했어요. 다시 시도해 주세요')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(router.state.location.pathname).toBe('/teams/7/practice-rooms/3');
  });
});

describe('상태 화면', () => {
  it('없거나 삭제된 연습실(404)이면 "찾을 수 없는 연습실이에요"와 "연습실 목록으로"이다', async () => {
    await openRoomScreen('/teams/7/practice-rooms/3', {
      rooms: { detailResponse: () => HttpResponse.json({ code: 'PRACTICE_ROOM_NOT_FOUND' }, { status: 404 }) },
      ready: () => screen.findByRole('heading', { name: '찾을 수 없는 연습실이에요' }),
    });
    expect(screen.getByRole('link', { name: '연습실 목록으로' })).toHaveAttribute('href', '/teams/7/practice-rooms');
    expect(screen.queryByRole('button', { name: '더 보기' })).not.toBeInTheDocument();
  });

  it('주소의 팀과 연습실의 팀이 다르면 "찾을 수 없는 연습실이에요"이다', async () => {
    await openRoomScreen('/teams/7/practice-rooms/3', {
      rooms: { detail: { ...ROOM_DETAIL, teamId: 8 } },
      ready: () => screen.findByRole('heading', { name: '찾을 수 없는 연습실이에요' }),
    });
  });

  it('불러오지 못하면 "불러오지 못했어요"와 "다시 불러오기"이다', async () => {
    await openRoomScreen('/teams/7/practice-rooms/3', {
      rooms: { detailResponse: () => HttpResponse.json({ code: 'X' }, { status: 500 }) },
      ready: () => screen.findByRole('heading', { name: '불러오지 못했어요' }),
    });
    expect(screen.getByRole('button', { name: '다시 불러오기' })).toBeInTheDocument();
  });

  it('처음 불러오는 중에는 뼈대 화면이다', async () => {
    await openRoomScreen('/teams/7/practice-rooms/3', {
      rooms: { detailResponse: () => new Promise<Response>(() => {}) as unknown as Response },
      ready: () => screen.findByRole('status', { name: '불러오는 중' }),
    });
  });
});
