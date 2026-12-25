import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ROOM_A, ROOM_B, type ScheduleWriteOptions } from '../test/scheduleApi';
import { openScheduleForm, pickStart, type } from '../test/scheduleFormPage';
import { server } from '../test/server';

// 03_Schedule_spec.md 화면 섹션의 "연습실 고르기 시트", "필수 참여자 시트", "연습실 등록과 수정"(입력칸). DESIGN.md 6번 "시트와 대화상자"
// 기준 시각: 한국 시간 11월 27일(금) 14:00. 팀원은 박준하(42, 24기), 김서연(50, 23기), 이도윤(51, 기수 없음)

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

const placeButton = () => screen.getByRole('button', { name: /^장소/ });
const requiredButton = () => screen.getByRole('button', { name: /^필수 참여자/ });
const submit = () => fireEvent.click(screen.getByRole('button', { name: '일정 만들기' }));

async function openRoomSheet(write: ScheduleWriteOptions = {}) {
  const opened = await openCreate(write);
  fireEvent.click(placeButton());
  const sheet = await screen.findByRole('dialog', { name: '장소 고르기' });
  return { ...opened, sheet };
}

describe('연습실 고르기 시트', () => {
  it('"장소 없이 두기"와 연습실 목록(이름과 주소, 주소가 없으면 이름만), 맨 아래 글자 버튼 "새 연습실 등록"이 있다', async () => {
    const { sheet } = await openRoomSheet();
    await within(sheet).findByText('합정 A룸');
    const rows = within(sheet).getAllByTestId('room-option');
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining('장소 없이 두기'),
      expect.stringContaining('합정 A룸'),
      expect.stringContaining('신촌 B룸'),
    ]);
    expect(rows[1]).toHaveTextContent('서울 마포구 양화로 100');
    expect(rows[2]).not.toHaveTextContent('서울');
    const add = within(sheet).getByRole('button', { name: '새 연습실 등록' });
    expect(add).toHaveAttribute('data-variant', 'text');
    expect(rows.at(-1)!.compareDocumentPosition(add) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('처음에는 "장소 없이 두기"에 체크가 있다', async () => {
    const { sheet } = await openRoomSheet();
    await within(sheet).findByText('합정 A룸');
    const rows = within(sheet).getAllByTestId('room-option');
    expect(rows[0]).toHaveAttribute('aria-current', 'true');
    expect(rows[1]).not.toHaveAttribute('aria-current');
  });

  it('연습실을 고르면 시트가 닫히고 장소 칸에 이름이 보이며, 다시 열면 그 행에 체크가 있다', async () => {
    const { sheet } = await openRoomSheet();
    fireEvent.click(await within(sheet).findByText('합정 A룸'));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '장소 고르기' })).not.toBeInTheDocument());
    expect(placeButton()).toHaveTextContent('합정 A룸');
    fireEvent.click(placeButton());
    const again = await screen.findByRole('dialog', { name: '장소 고르기' });
    const rows = await within(again).findAllByTestId('room-option');
    expect(rows[1]).toHaveAttribute('aria-current', 'true');
  });

  it('"장소 없이 두기"를 고르면 장소를 비운다', async () => {
    const { sheet } = await openRoomSheet();
    fireEvent.click(await within(sheet).findByText('합정 A룸'));
    await waitFor(() => expect(placeButton()).toHaveTextContent('합정 A룸'));
    fireEvent.click(placeButton());
    const again = await screen.findByRole('dialog', { name: '장소 고르기' });
    fireEvent.click(within(again).getByText('장소 없이 두기'));
    await waitFor(() => expect(placeButton()).toHaveTextContent('고르기'));
  });

  it('고른 연습실의 id를 일정에 담아 보낸다', async () => {
    const { sheet, write } = await openRoomSheet();
    fireEvent.click(await within(sheet).findByText('신촌 B룸'));
    await waitFor(() => expect(placeButton()).toHaveTextContent('신촌 B룸'));
    type('제목', '자유 연습');
    pickStart();
    submit();
    await waitFor(() => expect(write.created).toHaveLength(1));
    expect(write.created[0]).toMatchObject({ practiceRoomId: ROOM_B.id });
  });

  it('연습실이 없으면 "장소 없이 두기"와 "새 연습실 등록"만 있다', async () => {
    const { sheet } = await openRoomSheet({ rooms: [] });
    await waitFor(() => expect(within(sheet).getAllByTestId('room-option')).toHaveLength(1));
    expect(within(sheet).getByRole('button', { name: '새 연습실 등록' })).toBeInTheDocument();
  });

  it('목록을 불러오지 못하면 시트 안에 "불러오지 못했어요"와 "다시 불러오기"를 보여 주고, 누르면 다시 부른다', async () => {
    let failing = true;
    const { sheet, write } = await openRoomSheet({
      roomsResponse: () => (failing ? HttpResponse.json({ code: 'X' }, { status: 500 }) : HttpResponse.json([ROOM_A])),
    });
    expect(await within(sheet).findByRole('heading', { name: '불러오지 못했어요' })).toBeInTheDocument();
    failing = false;
    fireEvent.click(within(sheet).getByRole('button', { name: '다시 불러오기' }));
    expect(await within(sheet).findByText('합정 A룸')).toBeInTheDocument();
    expect(write.roomListCalls).toBeGreaterThanOrEqual(2);
  });
});

describe('새 연습실 등록(시트 안)', () => {
  async function openRegister(write: ScheduleWriteOptions = {}) {
    const opened = await openRoomSheet(write);
    fireEvent.click(await within(opened.sheet).findByRole('button', { name: '새 연습실 등록' }));
    await within(opened.sheet).findByRole('textbox', { name: '이름' });
    return opened;
  }
  const typeIn = (sheet: HTMLElement, label: string, value: string) =>
    fireEvent.change(within(sheet).getByRole('textbox', { name: label }), { target: { value } });

  it('같은 시트의 내용이 연습실 입력칸으로 바뀌고 왼쪽 위에 뒤로 버튼이 생긴다', async () => {
    const { sheet } = await openRegister();
    expect(screen.getByRole('dialog', { name: '새 연습실 등록' })).toBe(sheet);
    expect(within(sheet).getByRole('button', { name: '뒤로' })).toBeInTheDocument();
    const name = within(sheet).getByRole('textbox', { name: '이름' });
    expect(name).toHaveAttribute('placeholder', '합정 A룸');
    expect(name).toHaveAttribute('maxlength', '50');
    for (const label of ['주소', '비밀번호', '대관비', '메모']) {
      expect(within(sheet).getByRole('textbox', { name: label })).toBeInTheDocument();
    }
    expect(within(sheet).getByRole('textbox', { name: '비밀번호' })).toHaveAttribute('type', 'text');
    expect(within(sheet).getByTestId('field-unit')).toHaveTextContent('원');
    expect(within(sheet).getByRole('button', { name: '등록' })).toHaveAttribute('data-variant', 'primary');
  });

  it('뒤로를 누르면 연습실 목록으로 돌아온다', async () => {
    const { sheet } = await openRegister();
    fireEvent.click(within(sheet).getByRole('button', { name: '뒤로' }));
    expect(await screen.findByRole('dialog', { name: '장소 고르기' })).toBeInTheDocument();
    expect(await screen.findByText('합정 A룸')).toBeInTheDocument();
  });

  it('뒤로 갔다가 다시 등록으로 들어가면 쓰던 내용이 남아 있고, 시트를 닫으면 지운다', async () => {
    const { sheet } = await openRegister();
    typeIn(sheet, '이름', '홍대 C룸');
    typeIn(sheet, '메모', '지하 1층');
    fireEvent.click(within(sheet).getByRole('button', { name: '뒤로' }));
    fireEvent.click(await within(sheet).findByRole('button', { name: '새 연습실 등록' }));
    expect(await within(sheet).findByRole('textbox', { name: '이름' })).toHaveValue('홍대 C룸');
    expect(within(sheet).getByRole('textbox', { name: '메모' })).toHaveValue('지하 1층');

    fireEvent.click(within(sheet).getByRole('button', { name: '닫기' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    fireEvent.click(placeButton());
    const again = await screen.findByRole('dialog', { name: '장소 고르기' });
    fireEvent.click(await within(again).findByRole('button', { name: '새 연습실 등록' }));
    expect(await within(again).findByRole('textbox', { name: '이름' })).toHaveValue('');
    expect(within(again).getByRole('textbox', { name: '메모' })).toHaveValue('');
  });

  it('이름만 써서 등록하면 비운 칸은 null로 보내고, 목록으로 돌아오지 않고 새 연습실을 고른 채로 시트를 닫는다', async () => {
    const { sheet, write } = await openRegister();
    typeIn(sheet, '이름', ' 홍대 C룸 ');
    fireEvent.click(within(sheet).getByRole('button', { name: '등록' }));
    await waitFor(() => expect(write.roomBodies).toHaveLength(1));
    expect(write.roomBodies[0]).toEqual({
      name: '홍대 C룸',
      address: null,
      password: null,
      rentalFee: null,
      memo: null,
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(placeButton()).toHaveTextContent('홍대 C룸');
  });

  it('바깥 폼을 채워 둔 채 시트에서 연습실을 등록해도 일정은 만들어지지 않는다', async () => {
    const { write } = await openCreate();
    fireEvent.change(screen.getByRole('textbox', { name: '제목' }), { target: { value: '자유 연습' } });
    pickStart();
    fireEvent.click(placeButton());
    const sheet = await screen.findByRole('dialog', { name: '장소 고르기' });
    fireEvent.click(await within(sheet).findByRole('button', { name: '새 연습실 등록' }));
    typeIn(await screen.findByRole('dialog', { name: '새 연습실 등록' }), '이름', '홍대 C룸');
    fireEvent.click(within(sheet).getByRole('button', { name: '등록' }));
    await waitFor(() => expect(write.roomBodies).toHaveLength(1));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(write.created).toHaveLength(0);
  });

  it('모든 칸을 쓰면 대관비는 숫자로 보낸다', async () => {
    const { sheet, write } = await openRegister();
    typeIn(sheet, '이름', '홍대 C룸');
    typeIn(sheet, '주소', '서울 마포구 어울마당로 1');
    typeIn(sheet, '비밀번호', '1234*');
    typeIn(sheet, '대관비', '15000');
    typeIn(sheet, '메모', '정수기 있음');
    fireEvent.click(within(sheet).getByRole('button', { name: '등록' }));
    await waitFor(() => expect(write.roomBodies).toHaveLength(1));
    expect(write.roomBodies[0]).toEqual({
      name: '홍대 C룸',
      address: '서울 마포구 어울마당로 1',
      password: '1234*',
      rentalFee: 15000,
      memo: '정수기 있음',
    });
  });

  it('등록한 연습실은 다시 열면 목록에 있고 체크되어 있다', async () => {
    const { sheet } = await openRegister();
    typeIn(sheet, '이름', '홍대 C룸');
    fireEvent.click(within(sheet).getByRole('button', { name: '등록' }));
    await waitFor(() => expect(placeButton()).toHaveTextContent('홍대 C룸'));
    fireEvent.click(placeButton());
    const again = await screen.findByRole('dialog', { name: '장소 고르기' });
    const checked = await within(again).findByText('홍대 C룸');
    expect(checked.closest('[data-testid="room-option"]')).toHaveAttribute('aria-current', 'true');
  });

  it('이름이 비었거나 이모지가 있거나 50자를 넘으면 "이모지 없이 50자까지 써 주세요"이고 보내지 않는다', async () => {
    const { sheet, write } = await openRegister();
    for (const value of ['', '방 😀', '가'.repeat(51)]) {
      typeIn(sheet, '이름', value);
      fireEvent.click(within(sheet).getByRole('button', { name: '등록' }));
      expect(await within(sheet).findByText('이모지 없이 50자까지 써 주세요')).toBeInTheDocument();
    }
    expect(write.roomBodies).toHaveLength(0);
  });

  it.each(['-1', '1.5', '많이', '2147483648'])('대관비가 "%s"이면 "0 이상의 숫자로 써 주세요"이다', async (value) => {
    const { sheet, write } = await openRegister();
    typeIn(sheet, '이름', '홍대 C룸');
    typeIn(sheet, '대관비', value);
    fireEvent.click(within(sheet).getByRole('button', { name: '등록' }));
    expect(await within(sheet).findByText('0 이상의 숫자로 써 주세요')).toBeInTheDocument();
    expect(write.roomBodies).toHaveLength(0);
  });

  it('대관비 0은 보낼 수 있다', async () => {
    const { sheet, write } = await openRegister();
    typeIn(sheet, '이름', '무료 연습실');
    typeIn(sheet, '대관비', '0');
    fireEvent.click(within(sheet).getByRole('button', { name: '등록' }));
    await waitFor(() => expect(write.roomBodies).toHaveLength(1));
    expect(write.roomBodies[0]).toMatchObject({ rentalFee: 0 });
  });

  it('서버가 거절하면 그 칸 아래에 알린다(주소, 비밀번호, 메모, 대관비)', async () => {
    const { sheet } = await openRegister({
      createRoomResponse: () => HttpResponse.json({ code: 'INVALID_PRACTICE_ROOM_ADDRESS' }, { status: 400 }),
    });
    typeIn(sheet, '이름', '홍대 C룸');
    fireEvent.click(within(sheet).getByRole('button', { name: '등록' }));
    expect(await within(sheet).findByText('이모지 없이 50자까지 써 주세요')).toBeInTheDocument();
    expect(within(sheet).getByRole('textbox', { name: '주소' })).toHaveAttribute('aria-invalid', 'true');
  });

  it('그 밖의 오류(503)는 시트 안 버튼 위에 공통 문구를 보여 주고 입력은 그대로다', async () => {
    const { sheet } = await openRegister({
      createRoomResponse: () => HttpResponse.json({ code: 'SERVER_BUSY' }, { status: 503 }),
    });
    typeIn(sheet, '이름', '홍대 C룸');
    fireEvent.click(within(sheet).getByRole('button', { name: '등록' }));
    expect(await within(sheet).findByRole('alert')).toHaveTextContent('지금 사용하는 사람이 많아요');
    expect(within(sheet).getByRole('textbox', { name: '이름' })).toHaveValue('홍대 C룸');
  });
});

describe('필수 참여자 시트', () => {
  async function openRequiredSheet() {
    const opened = await openCreate();
    fireEvent.click(requiredButton());
    const sheet = await screen.findByRole('dialog', { name: '필수 참여자' });
    await within(sheet).findByRole('checkbox', { name: /박준하/ });
    return { ...opened, sheet };
  }
  const box = (sheet: HTMLElement, label: string) => within(sheet).getByRole('checkbox', { name: new RegExp(label) });

  it('팀원 목록(체크박스, 아바타, "기수 이름")과 맨 위 글자 버튼 "공연 명단 불러오기", 주요 버튼 "0명 선택"이 있다', async () => {
    const { sheet } = await openRequiredSheet();
    expect(within(sheet).getAllByRole('checkbox')).toHaveLength(3);
    expect(within(sheet).getAllByTestId('avatar')).toHaveLength(3);
    expect(within(sheet).getByText('24기 박준하')).toBeInTheDocument();
    expect(within(sheet).getByText('23기 김서연')).toBeInTheDocument();
    expect(within(sheet).getByText('이도윤')).toBeInTheDocument();
    const load = within(sheet).getByRole('button', { name: '공연 명단 불러오기' });
    expect(load).toHaveAttribute('data-variant', 'text');
    expect(load.compareDocumentPosition(box(sheet, '박준하')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(sheet).getByRole('button', { name: '0명 선택' })).toHaveAttribute('data-variant', 'primary');
  });

  it('처음에는 아무도 고르지 않았고, 팀장도 고르거나 뺄 수 있다', async () => {
    const { sheet } = await openRequiredSheet();
    for (const checkbox of within(sheet).getAllByRole('checkbox')) expect(checkbox).not.toBeChecked();
    fireEvent.click(box(sheet, '박준하'));
    expect(box(sheet, '박준하')).toBeChecked();
  });

  it('고를 때마다 주요 버튼이 "N명 선택"으로 바뀌고, 누르면 시트가 닫히며 필수 참여자 칸에 "2명"이 보인다', async () => {
    const { sheet } = await openRequiredSheet();
    fireEvent.click(box(sheet, '김서연'));
    fireEvent.click(box(sheet, '이도윤'));
    fireEvent.click(within(sheet).getByRole('button', { name: '2명 선택' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '필수 참여자' })).not.toBeInTheDocument());
    expect(requiredButton()).toHaveTextContent('2명');
  });

  it('0명도 고를 수 있다', async () => {
    const { sheet } = await openRequiredSheet();
    fireEvent.click(within(sheet).getByRole('button', { name: '0명 선택' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '필수 참여자' })).not.toBeInTheDocument());
    expect(requiredButton()).toHaveTextContent('0명');
  });

  it('다시 열면 고른 사람에 체크가 남아 있다', async () => {
    const { sheet } = await openRequiredSheet();
    fireEvent.click(box(sheet, '김서연'));
    fireEvent.click(within(sheet).getByRole('button', { name: '1명 선택' }));
    await waitFor(() => expect(requiredButton()).toHaveTextContent('1명'));
    fireEvent.click(requiredButton());
    const again = await screen.findByRole('dialog', { name: '필수 참여자' });
    expect(await within(again).findByRole('checkbox', { name: /김서연/ })).toBeChecked();
    expect(box(again, '박준하')).not.toBeChecked();
  });

  it('"선택"을 누르지 않고 닫으면 고른 것을 반영하지 않는다', async () => {
    const { sheet } = await openRequiredSheet();
    fireEvent.click(box(sheet, '김서연'));
    fireEvent.click(within(sheet).getByRole('button', { name: '닫기' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '필수 참여자' })).not.toBeInTheDocument());
    expect(requiredButton()).toHaveTextContent('0명');
  });

  it('고른 사람의 계정 id를 팀원 목록 순서대로 일정에 담아 보낸다', async () => {
    const { sheet, write } = await openRequiredSheet();
    fireEvent.click(box(sheet, '이도윤'));
    fireEvent.click(box(sheet, '김서연'));
    fireEvent.click(within(sheet).getByRole('button', { name: '2명 선택' }));
    await waitFor(() => expect(requiredButton()).toHaveTextContent('2명'));
    type('제목', '자유 연습');
    pickStart();
    submit();
    await waitFor(() => expect(write.created).toHaveLength(1));
    expect(write.created[0]).toMatchObject({ requiredAccountIds: [50, 51] });
  });
});

describe('공연 명단 불러오기', () => {
  async function openRequiredSheet() {
    const opened = await openCreate();
    fireEvent.click(requiredButton());
    const sheet = await screen.findByRole('dialog', { name: '필수 참여자' });
    await within(sheet).findByRole('checkbox', { name: /박준하/ });
    return { ...opened, sheet };
  }

  it('누르면 같은 시트가 공연 목록으로 바뀌고 뒤로 버튼이 생긴다. 뒤로를 누르면 팀원 목록으로 돌아온다', async () => {
    const { sheet } = await openRequiredSheet();
    fireEvent.click(within(sheet).getByRole('button', { name: '공연 명단 불러오기' }));
    expect(await within(sheet).findByText('2026 정기공연')).toBeInTheDocument();
    expect(within(sheet).getByText('쇼케이스')).toBeInTheDocument();
    fireEvent.click(within(sheet).getByRole('button', { name: '뒤로' }));
    expect(await within(sheet).findByRole('checkbox', { name: /박준하/ })).toBeInTheDocument();
  });

  it('공연을 고르면 지금 고른 사람을 그 명단으로 바꾸고 팀원 목록으로 돌아오며, 토스트를 띄운다', async () => {
    const { sheet } = await openRequiredSheet();
    // 이도윤을 먼저 골라 두면 명단으로 바뀌면서 빠진다. 명단: 박준하, 김서연(그리고 팀원이 아닌 정하늘)
    fireEvent.click(within(sheet).getByRole('checkbox', { name: /이도윤/ }));
    fireEvent.click(within(sheet).getByRole('button', { name: '공연 명단 불러오기' }));
    fireEvent.click(await within(sheet).findByText('2026 정기공연'));
    expect(await within(sheet).findByRole('checkbox', { name: /박준하/ })).toBeChecked();
    expect(within(sheet).getByRole('checkbox', { name: /김서연/ })).toBeChecked();
    expect(within(sheet).getByRole('checkbox', { name: /이도윤/ })).not.toBeChecked();
    expect(within(sheet).getByRole('button', { name: '2명 선택' })).toBeInTheDocument();
    expect(await screen.findByText('2026 정기공연 명단 2명을 불러왔어요')).toBeInTheDocument();
  });

  it('공연이 없으면 "공연이 없어요"를 보여 준다', async () => {
    const { sheet } = await openRequiredSheet();
    server.use(http.get('/api/teams/7/performances', () => HttpResponse.json([])));
    fireEvent.click(within(sheet).getByRole('button', { name: '공연 명단 불러오기' }));
    expect(await within(sheet).findByText('공연이 없어요')).toBeInTheDocument();
  });

  it('명단을 불러오지 못하면 토스트로 공통 문구를 띄우고 공연 목록에 남는다', async () => {
    const { sheet } = await openRequiredSheet();
    server.use(http.get('/api/performances/3/members', () => HttpResponse.json({ code: 'X' }, { status: 500 })));
    fireEvent.click(within(sheet).getByRole('button', { name: '공연 명단 불러오기' }));
    fireEvent.click(await within(sheet).findByText('2026 정기공연'));
    expect(await screen.findByText('문제가 생겨 처리하지 못했어요. 다시 시도해 주세요')).toBeInTheDocument();
    expect(within(sheet).getByText('쇼케이스')).toBeInTheDocument();
  });
});
