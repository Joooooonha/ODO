import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { openRoomScreen } from '../test/roomPage';
import { ROOM_DETAIL, type FakeRoomDetail, type RoomServerOptions } from '../test/scheduleApi';
import { type } from '../test/scheduleFormPage';

// 03_Schedule_spec.md 화면 섹션의 "연습실 등록과 수정", "상태별 화면". 입력 규칙은 일정 만들기의 연습실 시트와 같다

const reject = (code: string, status: number) => () => HttpResponse.json({ code }, { status });

function openNew(rooms: RoomServerOptions = {}, myRole: 'LEADER' | 'MEMBER' = 'LEADER') {
  return openRoomScreen('/teams/7/practice-rooms/new', {
    myRole,
    rooms,
    ready: () => screen.findByRole('textbox', { name: '이름' }),
  });
}

function openEdit(
  patch: Partial<FakeRoomDetail> = {},
  rooms: RoomServerOptions = {},
  myRole: 'LEADER' | 'MEMBER' = 'LEADER',
) {
  return openRoomScreen('/teams/7/practice-rooms/3/edit', {
    myRole,
    rooms: { detail: { ...ROOM_DETAIL, ...patch }, ...rooms },
    ready: () => screen.findByRole('textbox', { name: '이름' }),
  });
}

const submit = (name: '등록' | '저장') => fireEvent.click(screen.getByRole('button', { name }));

describe('등록 화면', () => {
  it('상단 바의 뒤로와 제목 "연습실 등록"이 있고, 흰 바탕에 아래 고정 주요 버튼 "등록"이 있다', async () => {
    await openNew();
    expect(screen.getByRole('button', { name: '뒤로' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: '연습실 등록' })).toBeInTheDocument();
    expect(within(screen.getByTestId('bottom-action')).getByRole('button', { name: '등록' })).toHaveAttribute(
      'data-variant',
      'primary',
    );
  });

  it('입력칸은 이름, 주소, 비밀번호, 대관비, 메모 순서로 있고 모두 비어 있다', async () => {
    await openNew();
    const boxes = screen.getAllByRole('textbox');
    expect(
      boxes.map((box) => box.getAttribute('aria-label') ?? (box as HTMLInputElement).labels?.[0]?.textContent),
    ).toEqual(['이름', '주소', '비밀번호', '대관비', '메모']);
    const name = screen.getByRole('textbox', { name: '이름' });
    expect(name).toHaveAttribute('placeholder', '합정 A룸');
    expect(name).toHaveAttribute('maxlength', '50');
    expect(screen.getByRole('textbox', { name: '주소' })).toHaveAttribute('maxlength', '50');
    expect(screen.getByRole('textbox', { name: '비밀번호' })).toHaveAttribute('type', 'text');
    expect(screen.getByRole('textbox', { name: '비밀번호' })).toHaveAttribute('maxlength', '50');
    expect(screen.getByTestId('field-unit')).toHaveTextContent('원');
    expect(screen.getByRole('textbox', { name: '메모' })).toHaveAttribute('maxlength', '300');
    for (const box of boxes) expect(box).toHaveValue('');
  });

  it('팀원이면 "연습실은 팀장만 등록할 수 있어요"와 "연습실 목록으로"를 보여 준다', async () => {
    await openRoomScreen('/teams/7/practice-rooms/new', {
      myRole: 'MEMBER',
      ready: () => screen.findByRole('heading', { name: '연습실은 팀장만 등록할 수 있어요' }),
    });
    expect(screen.getByRole('link', { name: '연습실 목록으로' })).toHaveAttribute('href', '/teams/7/practice-rooms');
    expect(screen.queryByRole('button', { name: '등록' })).not.toBeInTheDocument();
  });

  it('이름만 써서 등록하면 비운 칸은 null로 보내고, 앞뒤 공백은 자른다', async () => {
    const { api } = await openNew();
    type('이름', ' 홍대 C룸 ');
    submit('등록');
    await waitFor(() => expect(api.created).toHaveLength(1));
    expect(api.created[0]).toEqual({ name: '홍대 C룸', address: null, password: null, rentalFee: null, memo: null });
  });

  it('모든 칸을 쓰면 대관비는 숫자로 보낸다', async () => {
    const { api } = await openNew();
    type('이름', '홍대 C룸');
    type('주소', '서울 마포구 어울마당로 1');
    type('비밀번호', '1234*');
    type('대관비', '15000');
    type('메모', '정수기 있음');
    submit('등록');
    await waitFor(() => expect(api.created).toHaveLength(1));
    expect(api.created[0]).toEqual({
      name: '홍대 C룸',
      address: '서울 마포구 어울마당로 1',
      password: '1234*',
      rentalFee: 15000,
      memo: '정수기 있음',
    });
  });

  it('등록하면 연습실 상세로 가고, 토스트 "연습실을 등록했어요"를 띄우고, 목록을 새로 읽도록 표시한다', async () => {
    const { router, queryClient } = await openNew();
    queryClient.setQueryData(['teams', 7, 'practice-rooms'], []);
    type('이름', '홍대 C룸');
    submit('등록');
    await waitFor(() => expect(router.state.location.pathname).toBe('/teams/7/practice-rooms/9'));
    expect(await screen.findByText('연습실을 등록했어요')).toBeInTheDocument();
    expect(queryClient.getQueryState(['teams', 7, 'practice-rooms'])?.isInvalidated).toBe(true);
  });

  it('비워 둔 이름은 "이모지 없이 50자까지 써 주세요"이고 보내지 않는다', async () => {
    const { api } = await openNew();
    submit('등록');
    expect(await screen.findByText('이모지 없이 50자까지 써 주세요')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: '이름' })).toHaveFocus();
    expect(api.created).toHaveLength(0);
  });

  it.each([
    ['주소', '이모지 😀'],
    ['비밀번호', '이모지 😀'],
  ])('%s에 이모지를 쓰면 "이모지 없이 50자까지 써 주세요"이다', async (label, value) => {
    const { api } = await openNew();
    type('이름', '홍대 C룸');
    type(label, value);
    submit('등록');
    expect(await screen.findByText('이모지 없이 50자까지 써 주세요')).toBeInTheDocument();
    expect(api.created).toHaveLength(0);
  });

  it('메모에 이모지를 쓰면 "이모지 없이 300자까지 써 주세요"이다', async () => {
    await openNew();
    type('이름', '홍대 C룸');
    type('메모', '좋아요 😀');
    submit('등록');
    expect(await screen.findByText('이모지 없이 300자까지 써 주세요')).toBeInTheDocument();
  });

  it.each(['-1', '1.5', '많이', '2147483648'])('대관비 "%s"는 "0 이상의 숫자로 써 주세요"이다', async (value) => {
    const { api } = await openNew();
    type('이름', '홍대 C룸');
    type('대관비', value);
    submit('등록');
    expect(await screen.findByText('0 이상의 숫자로 써 주세요')).toBeInTheDocument();
    expect(api.created).toHaveLength(0);
  });

  it('대관비 0은 보낸다', async () => {
    const { api } = await openNew();
    type('이름', '홍대 C룸');
    type('대관비', '0');
    submit('등록');
    await waitFor(() => expect(api.created).toHaveLength(1));
    expect(api.created[0]).toMatchObject({ rentalFee: 0 });
  });

  it.each([
    ['INVALID_PRACTICE_ROOM_NAME', '이름', '이모지 없이 50자까지 써 주세요'],
    ['INVALID_PRACTICE_ROOM_ADDRESS', '주소', '이모지 없이 50자까지 써 주세요'],
    ['INVALID_PRACTICE_ROOM_PASSWORD', '비밀번호', '이모지 없이 50자까지 써 주세요'],
    ['INVALID_RENTAL_FEE', '대관비', '0 이상의 숫자로 써 주세요'],
    ['INVALID_PRACTICE_ROOM_MEMO', '메모', '이모지 없이 300자까지 써 주세요'],
  ])('서버의 %s는 %s 칸 아래에 "%s"로 보여 준다', async (code, label, message) => {
    await openNew({ createResponse: reject(code, 400) });
    type('이름', '홍대 C룸');
    submit('등록');
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: label })).toHaveFocus();
  });

  it('403은 버튼 위에 "이 일을 할 권한이 없어요"를 보여 주고, 입력은 그대로다', async () => {
    await openNew({ createResponse: reject('NOT_TEAM_LEADER', 403) });
    type('이름', '홍대 C룸');
    submit('등록');
    const bar = screen.getByTestId('bottom-action');
    expect(await within(bar).findByRole('alert')).toHaveTextContent('이 일을 할 권한이 없어요');
    expect(screen.getByRole('textbox', { name: '이름' })).toHaveValue('홍대 C룸');
  });

  it('그 밖의 오류(503)는 버튼 위에 공통 문구를 보여 주고, 입력은 그대로다', async () => {
    await openNew({ createResponse: reject('SERVER_BUSY', 503) });
    type('이름', '홍대 C룸');
    submit('등록');
    const bar = screen.getByTestId('bottom-action');
    expect(await within(bar).findByRole('alert')).toHaveTextContent('지금 사용하는 사람이 많아요');
    expect(screen.getByRole('textbox', { name: '이름' })).toHaveValue('홍대 C룸');
  });

  it('보내는 동안 버튼은 요청 중 표시이고 다시 누를 수 없다', async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { api } = await openNew({
      createResponse: () => gate.then(() => HttpResponse.json({ code: 'X' }, { status: 503 })) as unknown as Response,
    });
    type('이름', '홍대 C룸');
    submit('등록');
    submit('등록');
    await act(async () => {});
    expect(api.created).toHaveLength(1);
    expect(screen.getByRole('button', { name: '등록' })).toHaveAttribute('aria-busy', 'true');
    release();
  });

  it('쓰던 내용이 있는 채로 뒤로 가려 하면 버리겠냐고 묻는다', async () => {
    await openNew();
    type('이름', '홍대 C룸');
    fireEvent.click(screen.getByRole('button', { name: '뒤로' }));
    expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
  });
});

describe('수정 화면', () => {
  it('상단 바의 뒤로와 제목 "연습실 수정", 주요 버튼 "저장"이 있고, 지금 값이 채워져 있다', async () => {
    await openEdit();
    expect(screen.getByRole('heading', { level: 1, name: '연습실 수정' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '저장' })).toHaveAttribute('data-variant', 'primary');
    expect(screen.getByRole('textbox', { name: '이름' })).toHaveValue('합정 A룸');
    expect(screen.getByRole('textbox', { name: '주소' })).toHaveValue('서울 마포구 양화로 100');
    expect(screen.getByRole('textbox', { name: '비밀번호' })).toHaveValue('1234*');
    expect(screen.getByRole('textbox', { name: '대관비' })).toHaveValue('15000');
    expect(screen.getByRole('textbox', { name: '메모' })).toHaveValue('정수기 있음');
  });

  it('없는 값은 빈 칸이다', async () => {
    await openEdit({ address: null, password: null, rentalFee: null, memo: null });
    for (const label of ['주소', '비밀번호', '대관비', '메모'])
      expect(screen.getByRole('textbox', { name: label })).toHaveValue('');
  });

  it('바꾸지 않고 저장하면 지금 값을 그대로 보낸다', async () => {
    const { api } = await openEdit();
    submit('저장');
    await waitFor(() => expect(api.updated).toHaveLength(1));
    expect(api.updated[0]).toEqual({
      name: '합정 A룸',
      address: '서울 마포구 양화로 100',
      password: '1234*',
      rentalFee: 15000,
      memo: '정수기 있음',
    });
  });

  it('칸을 비우면 null로 보낸다', async () => {
    const { api } = await openEdit();
    type('주소', '');
    type('대관비', '');
    submit('저장');
    await waitFor(() => expect(api.updated).toHaveLength(1));
    expect(api.updated[0]).toMatchObject({ address: null, rentalFee: null });
  });

  it('저장하면 연습실 상세로 가고, 토스트 "저장했어요"를 띄우고, 목록과 상세를 새로 읽도록 표시한다', async () => {
    const { router, queryClient } = await openEdit();
    queryClient.setQueryData(['teams', 7, 'practice-rooms'], []);
    type('이름', '합정 B룸');
    submit('저장');
    await waitFor(() => expect(router.state.location.pathname).toBe('/teams/7/practice-rooms/3'));
    expect(await screen.findByText('저장했어요')).toBeInTheDocument();
    expect(queryClient.getQueryState(['teams', 7, 'practice-rooms'])?.isInvalidated).toBe(true);
  });

  it('이름을 비우면 "이모지 없이 50자까지 써 주세요"이고 보내지 않는다', async () => {
    const { api } = await openEdit();
    type('이름', '');
    submit('저장');
    expect(await screen.findByText('이모지 없이 50자까지 써 주세요')).toBeInTheDocument();
    expect(api.updated).toHaveLength(0);
  });

  it('서버의 INVALID_RENTAL_FEE는 대관비 칸 아래에 보여 준다', async () => {
    await openEdit({}, { updateResponse: reject('INVALID_RENTAL_FEE', 400) });
    submit('저장');
    expect(await screen.findByText('0 이상의 숫자로 써 주세요')).toBeInTheDocument();
  });

  it('403은 버튼 위에 "이 일을 할 권한이 없어요"를 보여 주고 입력은 그대로다', async () => {
    await openEdit({}, { updateResponse: reject('NOT_TEAM_LEADER', 403) });
    type('이름', '합정 B룸');
    submit('저장');
    const bar = screen.getByTestId('bottom-action');
    expect(await within(bar).findByRole('alert')).toHaveTextContent('이 일을 할 권한이 없어요');
    expect(screen.getByRole('textbox', { name: '이름' })).toHaveValue('합정 B룸');
  });

  it('그 밖의 오류(503)는 버튼 위에 공통 문구를 보여 주고 입력은 그대로다', async () => {
    await openEdit({}, { updateResponse: reject('SERVER_BUSY', 503) });
    type('이름', '합정 B룸');
    submit('저장');
    const bar = screen.getByTestId('bottom-action');
    expect(await within(bar).findByRole('alert')).toHaveTextContent('지금 사용하는 사람이 많아요');
    expect(screen.getByRole('textbox', { name: '이름' })).toHaveValue('합정 B룸');
  });

  it('저장하려는데 연습실이 지워졌으면(404) 버튼 위에 "찾을 수 없는 연습실이에요"를 보여 준다', async () => {
    await openEdit({}, { updateResponse: reject('PRACTICE_ROOM_NOT_FOUND', 404) });
    submit('저장');
    const bar = screen.getByTestId('bottom-action');
    expect(await within(bar).findByRole('alert')).toHaveTextContent('찾을 수 없는 연습실이에요');
  });

  it('팀원이면 "연습실은 팀장만 고칠 수 있어요"와 "연습실 상세로"를 보여 준다', async () => {
    await openRoomScreen('/teams/7/practice-rooms/3/edit', {
      myRole: 'MEMBER',
      ready: () => screen.findByRole('heading', { name: '연습실은 팀장만 고칠 수 있어요' }),
    });
    expect(screen.getByRole('link', { name: '연습실 상세로' })).toHaveAttribute('href', '/teams/7/practice-rooms/3');
  });

  it('없거나 삭제된 연습실(404)이면 "찾을 수 없는 연습실이에요"와 "연습실 목록으로"이다', async () => {
    await openRoomScreen('/teams/7/practice-rooms/3/edit', {
      rooms: { detailResponse: reject('PRACTICE_ROOM_NOT_FOUND', 404) },
      ready: () => screen.findByRole('heading', { name: '찾을 수 없는 연습실이에요' }),
    });
    expect(screen.getByRole('link', { name: '연습실 목록으로' })).toHaveAttribute('href', '/teams/7/practice-rooms');
  });

  it('주소의 팀과 연습실의 팀이 다르면 "찾을 수 없는 연습실이에요"이다', async () => {
    await openRoomScreen('/teams/7/practice-rooms/3/edit', {
      rooms: { detail: { ...ROOM_DETAIL, teamId: 8 } },
      ready: () => screen.findByRole('heading', { name: '찾을 수 없는 연습실이에요' }),
    });
  });

  it('불러오지 못하면 "불러오지 못했어요"와 "다시 불러오기"이다', async () => {
    await openRoomScreen('/teams/7/practice-rooms/3/edit', {
      rooms: { detailResponse: reject('X', 500) },
      ready: () => screen.findByRole('heading', { name: '불러오지 못했어요' }),
    });
  });

  it('처음 불러오는 중에는 뼈대 화면이다', async () => {
    await openRoomScreen('/teams/7/practice-rooms/3/edit', {
      rooms: { detailResponse: () => new Promise<Response>(() => {}) as unknown as Response },
      ready: () => screen.findByRole('status', { name: '불러오는 중' }),
    });
  });
});
