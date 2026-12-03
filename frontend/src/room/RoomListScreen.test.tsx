import { fireEvent, screen, within } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { ROOM_A, ROOM_B } from '../test/scheduleApi';
import { openRoomScreen } from '../test/roomPage';

// 03_Schedule_spec.md 화면 섹션의 "연습실 목록", "상태별 화면". DESIGN.md 6번 "목록 행", "화면 바탕과 묶음 영역"

const open = (options: Partial<Parameters<typeof openRoomScreen>[1]> = {}) =>
  openRoomScreen('/teams/7/practice-rooms', {
    ready: () => screen.findAllByTestId('practice-room'),
    ...options,
  });

describe('목록', () => {
  it('상단 바의 뒤로와 제목 "연습실"이 있고, 연습실마다 흰 묶음 하나다', async () => {
    await open();
    expect(screen.getByTestId('screen-practice-rooms')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '뒤로' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: '연습실' })).toBeInTheDocument();
    const rows = screen.getAllByTestId('practice-room');
    expect(rows).toHaveLength(2);
    for (const row of rows) expect(row.closest('[data-tone="white"]')).not.toBeNull();
    expect(rows[0]!.closest('section')).not.toBe(rows[1]!.closest('section'));
  });

  it('서버가 준 순서(이름순)대로 이름, 주소, 대관비를 보여 주고, 누르면 상세로 간다', async () => {
    await open();
    const [first, second] = screen.getAllByTestId('practice-room');
    expect(first).toHaveTextContent('합정 A룸');
    expect(first).toHaveTextContent('서울 마포구 양화로 100');
    expect(first).toHaveTextContent('15,000원');
    expect(first).toHaveAttribute('href', '/teams/7/practice-rooms/3');
    expect(within(first!).getByTestId('row-chevron')).toBeInTheDocument();
    expect(second).toHaveTextContent('신촌 B룸');
    expect(second).toHaveAttribute('href', '/teams/7/practice-rooms/4');
  });

  it('주소가 없으면 "주소 없음", 대관비가 없으면 칩이 없다', async () => {
    await open();
    const second = screen.getAllByTestId('practice-room')[1]!;
    expect(second).toHaveTextContent('주소 없음');
    expect(second.textContent).not.toMatch(/원/);
    expect(within(second).queryByTestId('chip')).not.toBeInTheDocument();
  });

  it('대관비 칩은 중립 색이다', async () => {
    await open();
    const chip = within(screen.getAllByTestId('practice-room')[0]!).getByText('15,000원');
    expect(chip).toHaveAttribute('data-tone', 'neutral');
  });

  it('대관비가 0원이면 "0원" 칩을 보여 준다', async () => {
    await open({ rooms: { rooms: [{ ...ROOM_A, rentalFee: 0 }] } });
    expect(screen.getByText('0원')).toBeInTheDocument();
  });
});

describe('연습실 등록 버튼', () => {
  it('팀장에게는 아래 고정 주요 버튼 "연습실 등록"이 보이고 등록 화면으로 간다', async () => {
    await open();
    const action = screen.getByTestId('bottom-action');
    const link = within(action).getByRole('link', { name: '연습실 등록' });
    expect(link).toHaveAttribute('href', '/teams/7/practice-rooms/new');
    expect(link).toHaveAttribute('data-variant', 'primary');
  });

  it('팀원에게는 없다', async () => {
    await open({ myRole: 'MEMBER' });
    expect(screen.queryByRole('link', { name: '연습실 등록' })).not.toBeInTheDocument();
  });
});

describe('상태 화면', () => {
  it('처음 불러오는 중에는 뼈대 화면이다', async () => {
    await openRoomScreen('/teams/7/practice-rooms', {
      rooms: { listResponse: () => new Promise<Response>(() => {}) as unknown as Response },
      ready: () => screen.findByRole('status', { name: '불러오는 중' }),
    });
  });

  it('연습실이 없으면 팀장에게 "자주 쓰는 연습실을 등록해 보세요"와 "연습실 등록"을 보여 준다', async () => {
    await openRoomScreen('/teams/7/practice-rooms', {
      rooms: { rooms: [] },
      ready: () => screen.findByRole('heading', { name: '자주 쓰는 연습실을 등록해 보세요' }),
    });
    expect(screen.getAllByRole('link', { name: '연습실 등록' }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('link', { name: '연습실 등록' })[0]).toHaveAttribute(
      'href',
      '/teams/7/practice-rooms/new',
    );
  });

  it('연습실이 없으면 팀원에게 "팀장이 연습실을 등록하면 여기에 보여요"만 보여 준다', async () => {
    await openRoomScreen('/teams/7/practice-rooms', {
      myRole: 'MEMBER',
      rooms: { rooms: [] },
      ready: () => screen.findByRole('heading', { name: '팀장이 연습실을 등록하면 여기에 보여요' }),
    });
    expect(screen.queryByRole('link', { name: '연습실 등록' })).not.toBeInTheDocument();
  });

  it('불러오지 못하면 "불러오지 못했어요"와 "다시 불러오기"이고, 누르면 다시 읽는다', async () => {
    let fail = true;
    const { api } = await openRoomScreen('/teams/7/practice-rooms', {
      rooms: {
        listResponse: () => (fail ? HttpResponse.json({ code: 'X' }, { status: 500 }) : HttpResponse.json([ROOM_B])),
      },
      ready: () => screen.findByRole('heading', { name: '불러오지 못했어요' }),
    });
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: '다시 불러오기' }));
    expect(await screen.findByText('신촌 B룸')).toBeInTheDocument();
    expect(api.listCalls).toBeGreaterThanOrEqual(2);
  });
});
