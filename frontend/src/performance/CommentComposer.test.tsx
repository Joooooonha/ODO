import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeMedia } from '../test/fakeMedia';
import { setViewportWidth } from '../test/viewport';
import { loadVideo, openVideoDetail } from '../test/videoDetailPage';

// 08_PracticeVideo_spec.md "코멘트 시트", "영상 상세 (PC)", 상태별 화면의 코멘트 행. DESIGN.md 6번 "코멘트 스레드", 7번
// 31번 영상(남이 올림)을 연다. 내 계정은 42번(박준하, 24기)이다

beforeEach(() => {
  FakeMedia.install();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-27T05:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  FakeMedia.restore();
});

async function open(options: Parameters<typeof openVideoDetail>[0] = {}) {
  const opened = await openVideoDetail(options);
  await screen.findAllByTestId('thread').catch(() => []);
  act(() => loadVideo(opened.video, 125));
  return opened;
}

const area = () => screen.getByTestId('video-comments');
const threadsNow = () => screen.getAllByTestId('thread');
const positions = () => threadsNow().map((node) => node.dataset.position);
const sheet = (name: string) => screen.findByRole('dialog', { name });
const NEW_BUTTON = /^\d+:\d\d에 코멘트$/;
const commentButton = () => screen.getByRole('button', { name: NEW_BUTTON });

async function type(textbox: HTMLElement, value: string) {
  fireEvent.change(textbox, { target: { value } });
}

describe('휴대폰: 아래 고정 버튼', () => {
  it('"m:ss에 코멘트"는 재생 위치를 따라 글자가 바뀐다', async () => {
    const { video } = await open();
    expect(commentButton()).toHaveAccessibleName('0:00에 코멘트');
    act(() => FakeMedia.timeUpdate(video, 41.9));
    expect(commentButton()).toHaveAccessibleName('0:41에 코멘트');
    act(() => FakeMedia.timeUpdate(video, 125));
    expect(commentButton()).toHaveAccessibleName('2:05에 코멘트');
  });

  it('버튼 글자의 숫자는 고정폭(data-tabular)이고, 값이 바뀌어도 화면 읽기 프로그램에 알리지 않는다(aria-live 없음)', async () => {
    await open();
    const button = commentButton();
    expect(within(button).getByTestId('comment-time')).toHaveAttribute('data-tabular', 'true');
    expect(button.closest('[aria-live]')).toBeNull();
    expect(button.querySelector('[aria-live]')).toBeNull();
    expect(button).toHaveAttribute('data-variant', 'primary');
  });

  it('누르면 영상을 일시 정지하고 시트를 연다. 시트 맨 위에 그때 잡힌 시점을 칩으로 보여 준다', async () => {
    const { video } = await open();
    fireEvent.click(screen.getByRole('button', { name: '재생' }));
    act(() => FakeMedia.timeUpdate(video, 24.7));
    fireEvent.click(commentButton());
    const dialog = await sheet('코멘트');
    expect(FakeMedia.pauseCount(video)).toBe(1);
    expect(within(dialog).getByTestId('time-chip')).toHaveTextContent('0:24');
    // 재생 위치가 더 바뀌어도(다시 재생해도) 잡은 시점은 그대로다
    act(() => FakeMedia.timeUpdate(video, 60));
    expect(within(dialog).getByTestId('time-chip')).toHaveTextContent('0:24');
  });

  it('시트에는 라벨 "코멘트"의 입력칸(안내 문구), 글자 수 0/300, 주요 버튼 "코멘트 달기"가 있다', async () => {
    await open();
    fireEvent.click(commentButton());
    const dialog = await sheet('코멘트');
    const input = within(dialog).getByRole('textbox', { name: '코멘트' });
    expect(input).toHaveAttribute('placeholder', '앞줄은 반 박자 빠르게 맞춰 주세요');
    expect(within(dialog).getByTestId('char-count')).toHaveTextContent('0/300');
    expect(within(dialog).getByRole('button', { name: '코멘트 달기' })).toHaveAttribute('data-variant', 'primary');
  });

  it('글자 수는 보이는 글자로 센다("👍🏽👍🏽"는 2/300)', async () => {
    await open();
    fireEvent.click(commentButton());
    const dialog = await sheet('코멘트');
    await type(within(dialog).getByRole('textbox', { name: '코멘트' }), '👍🏽👍🏽');
    expect(within(dialog).getByTestId('char-count')).toHaveTextContent('2/300');
  });
});

describe('휴대폰: 새 코멘트 보내기', () => {
  async function send(text: string, at = 24) {
    const opened = await open({});
    act(() => FakeMedia.timeUpdate(opened.video, at));
    fireEvent.click(commentButton());
    const dialog = await sheet('코멘트');
    await type(within(dialog).getByRole('textbox', { name: '코멘트' }), text);
    fireEvent.click(within(dialog).getByRole('button', { name: '코멘트 달기' }));
    return { ...opened, dialog };
  }

  it('시점(초, 소수점 아래 버림)과 내용을 보내고, 응답으로 목록의 시점 순서에 맞는 자리에 넣어 펼친다. 목록은 다시 부르지 않는다', async () => {
    const { api } = await send('  여기 입이 안 맞아요  ', 24.9);
    await waitFor(() => expect(positions()).toEqual(['8', '24', '42']));
    expect(api.threadBodies).toEqual([{ positionSeconds: 24, content: '여기 입이 안 맞아요' }]);
    const created = threadsNow()[1];
    expect(created).toHaveAttribute('data-expanded', 'true');
    expect(within(created).getByText('여기 입이 안 맞아요')).toBeInTheDocument();
    expect(api.threadCalls).toBe(1);
    expect(within(area()).getByRole('heading', { level: 2, name: '코멘트 4' })).toBeInTheDocument();
  });

  it('시트를 닫고 토스트 "코멘트를 달았어요"를 띄운다', async () => {
    await send('좋아요');
    expect(await screen.findByText('코멘트를 달았어요')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '코멘트' })).not.toBeInTheDocument());
  });

  it('같은 시점의 스레드가 이미 있으면 그 뒤에 넣는다', async () => {
    await send('같은 시점이에요', 42);
    await waitFor(() => expect(positions()).toEqual(['8', '42', '42']));
    expect(within(threadsNow()[2]).getByText('같은 시점이에요')).toBeInTheDocument();
  });

  it('보낸 뒤 다시 열면 입력칸이 비어 있다', async () => {
    await send('보낼 글');
    await screen.findByText('코멘트를 달았어요');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '코멘트' })).not.toBeInTheDocument());
    fireEvent.click(commentButton());
    expect(within(await sheet('코멘트')).getByRole('textbox', { name: '코멘트' })).toHaveValue('');
  });
});

describe('휴대폰: 보내기 전 확인과 거절', () => {
  async function openSheet() {
    const opened = await open();
    fireEvent.click(commentButton());
    const dialog = await sheet('코멘트');
    return { ...opened, dialog, input: within(dialog).getByRole('textbox', { name: '코멘트' }) };
  }
  const submit = (dialog: HTMLElement) => fireEvent.click(within(dialog).getByRole('button', { name: '코멘트 달기' }));

  it('비우거나 공백만 두고 누르면 입력칸 아래에 "코멘트를 입력해 주세요"를 보여 주고 보내지 않는다', async () => {
    const { dialog, input, api } = await openSheet();
    await type(input, '   ');
    submit(dialog);
    expect(await within(dialog).findByText('코멘트를 입력해 주세요')).toBeInTheDocument();
    expect(api.threadBodies).toHaveLength(0);
  });

  it('301자면 글자 수가 한도 색이 되고, 누르면 "300자까지 쓸 수 있어요"를 보여 주고 보내지 않는다', async () => {
    const { dialog, input, api } = await openSheet();
    await type(input, '가'.repeat(301));
    expect(within(dialog).getByTestId('char-count')).toHaveTextContent('301/300');
    expect(within(dialog).getByTestId('char-count')).toHaveAttribute('data-limit', 'true');
    submit(dialog);
    expect(await within(dialog).findByText('300자까지 쓸 수 있어요')).toBeInTheDocument();
    expect(api.threadBodies).toHaveLength(0);
  });

  it.each([
    ['INVALID_COMMENT_CONTENT', 400, '1~300자로 써 주세요'],
    ['INVALID_COMMENT_POSITION', 400, '문제가 생겨 처리하지 못했어요. 다시 시도해 주세요'],
    ['PRACTICE_VIDEO_NOT_FOUND', 404, '영상이 삭제되어 코멘트를 달 수 없어요'],
    ['X', 500, '문제가 생겨 처리하지 못했어요. 다시 시도해 주세요'],
  ])('%s는 시트의 버튼 바로 위에 "%s" 문구를 보여 주고, 입력한 글은 지우지 않는다', async (code, status, message) => {
    const opened = await open({ createThreadResponse: () => HttpResponse.json({ code }, { status }) });
    fireEvent.click(commentButton());
    const dialog = await sheet('코멘트');
    const input = within(dialog).getByRole('textbox', { name: '코멘트' });
    await type(input, '쓰던 글');
    submit(dialog);
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(message);
    expect(input).toHaveValue('쓰던 글');
    expect(screen.getByRole('dialog', { name: '코멘트' })).toBeInTheDocument();
    expect(opened.api.threadBodies).toHaveLength(1);
  });
});

describe('휴대폰: 쓰던 글', () => {
  it('닫을 때는 확인하지 않고, 같은 영상 화면에 있는 동안 다시 열면 쓰던 글을 채워 준다', async () => {
    await open();
    fireEvent.click(commentButton());
    let dialog = await sheet('코멘트');
    await type(within(dialog).getByRole('textbox', { name: '코멘트' }), '쓰다 만 글');
    fireEvent.click(within(dialog).getByRole('button', { name: '닫기' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '코멘트' })).not.toBeInTheDocument());
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    fireEvent.click(commentButton());
    dialog = await sheet('코멘트');
    expect(within(dialog).getByRole('textbox', { name: '코멘트' })).toHaveValue('쓰다 만 글');
  });

  it('다시 열면 시점은 그때의 재생 위치로 새로 잡는다', async () => {
    const { video } = await open();
    act(() => FakeMedia.timeUpdate(video, 10));
    fireEvent.click(commentButton());
    let dialog = await sheet('코멘트');
    fireEvent.click(within(dialog).getByRole('button', { name: '닫기' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '코멘트' })).not.toBeInTheDocument());
    act(() => FakeMedia.timeUpdate(video, 33));
    fireEvent.click(commentButton());
    dialog = await sheet('코멘트');
    expect(within(dialog).getByTestId('time-chip')).toHaveTextContent('0:33');
  });
});

describe('휴대폰: 답하기', () => {
  async function openReply(options: Parameters<typeof openVideoDetail>[0] = {}) {
    const opened = await open(options);
    fireEvent.click(within(threadsNow().find((n) => n.dataset.position === '42')!).getByTestId('thread-toggle'));
    fireEvent.click(
      within(threadsNow().find((n) => n.dataset.position === '42')!).getByRole('button', { name: '답하기' }),
    );
    const dialog = await sheet('답');
    return { ...opened, dialog };
  }

  it('같은 시트가 열리고, 시점 칩 대신 "0:42 스레드에 답하는 중"을 보여 준다. 영상은 멈추지 않는다', async () => {
    const opened = await open();
    fireEvent.click(screen.getByRole('button', { name: '재생' }));
    const at42 = () => threadsNow().find((n) => n.dataset.position === '42')!;
    fireEvent.click(within(at42()).getByTestId('thread-toggle'));
    const pausesBefore = FakeMedia.pauseCount(opened.video);
    fireEvent.click(within(at42()).getByRole('button', { name: '답하기' }));
    const dialog = await sheet('답');
    expect(within(dialog).getByTestId('reply-target')).toHaveTextContent('0:42 스레드에 답하는 중');
    expect(within(dialog).queryByTestId('time-chip')).not.toBeInTheDocument();
    expect(within(dialog).getByRole('textbox', { name: '답' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: '답 달기' })).toHaveAttribute('data-variant', 'primary');
    expect(FakeMedia.pauseCount(opened.video)).toBe(pausesBefore);
  });

  it('답을 보내면 그 스레드 끝에 넣고, 시트를 닫고 토스트 "답을 달았어요"를 띄운다. 목록은 다시 부르지 않는다', async () => {
    const { dialog, api } = await openReply();
    await type(within(dialog).getByRole('textbox', { name: '답' }), '  고마워요  ');
    fireEvent.click(within(dialog).getByRole('button', { name: '답 달기' }));
    expect(await screen.findByText('답을 달았어요')).toBeInTheDocument();
    expect(api.replies).toEqual([{ threadId: 501, content: '고마워요' }]);
    const thread = threadsNow().find((n) => n.dataset.position === '42')!;
    const items = within(thread).getAllByTestId('comment');
    expect(items).toHaveLength(3);
    expect(within(items[2]).getByText('고마워요')).toBeInTheDocument();
    expect(items[2]).toHaveAttribute('data-reply', 'true');
    expect(thread).toHaveAttribute('data-expanded', 'true');
    expect(within(area()).getByRole('heading', { level: 2, name: '코멘트 4' })).toBeInTheDocument();
    expect(api.threadCalls).toBe(1);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '답' })).not.toBeInTheDocument());
  });

  it('공백뿐이면 "답을 입력해 주세요"를 보여 주고 보내지 않는다', async () => {
    const { dialog, api } = await openReply();
    await type(within(dialog).getByRole('textbox', { name: '답' }), '  ');
    fireEvent.click(within(dialog).getByRole('button', { name: '답 달기' }));
    expect(await within(dialog).findByText('답을 입력해 주세요')).toBeInTheDocument();
    expect(api.replies).toHaveLength(0);
  });

  it('PRACTICE_VIDEO_THREAD_NOT_FOUND는 "영상이 삭제되어 코멘트를 달 수 없어요"를 버튼 바로 위에 보여 주고 입력은 지우지 않는다', async () => {
    const { dialog } = await openReply({
      replyResponse: () => HttpResponse.json({ code: 'PRACTICE_VIDEO_THREAD_NOT_FOUND' }, { status: 404 }),
    });
    const input = within(dialog).getByRole('textbox', { name: '답' });
    await type(input, '쓰던 답');
    fireEvent.click(within(dialog).getByRole('button', { name: '답 달기' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('영상이 삭제되어 코멘트를 달 수 없어요');
    expect(input).toHaveValue('쓰던 답');
  });

  it('쓰던 답은 같은 스레드에 다시 답할 때 채워 주고, 새 코멘트의 쓰던 글과 섞이지 않는다', async () => {
    const { dialog } = await openReply();
    await type(within(dialog).getByRole('textbox', { name: '답' }), '쓰던 답');
    fireEvent.click(within(dialog).getByRole('button', { name: '닫기' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '답' })).not.toBeInTheDocument());
    fireEvent.click(commentButton());
    expect(within(await sheet('코멘트')).getByRole('textbox', { name: '코멘트' })).toHaveValue('');
    fireEvent.click(within(screen.getByRole('dialog', { name: '코멘트' })).getByRole('button', { name: '닫기' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '코멘트' })).not.toBeInTheDocument());
    fireEvent.click(
      within(threadsNow().find((n) => n.dataset.position === '42')!).getByRole('button', { name: '답하기' }),
    );
    expect(within(await sheet('답')).getByRole('textbox', { name: '답' })).toHaveValue('쓰던 답');
  });
});

describe('PC: 시트 대신 코멘트 열 맨 아래 입력 영역', () => {
  beforeEach(() => setViewportWidth(1280));

  const composer = () => within(area()).getByTestId('comment-composer');

  it('아래 고정 버튼과 시트는 없고, 코멘트 열 안에 시점 칩, 입력칸, "코멘트 달기"가 있다', async () => {
    await open();
    expect(screen.queryByRole('button', { name: NEW_BUTTON })).not.toBeInTheDocument();
    expect(within(composer()).getByTestId('time-chip')).toBeInTheDocument();
    expect(within(composer()).getByRole('textbox', { name: '코멘트' })).toBeInTheDocument();
    expect(within(composer()).getByRole('button', { name: '코멘트 달기' })).toHaveAttribute('data-variant', 'primary');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('입력칸에 포커스가 가면 영상을 일시 정지하고 그때의 시점을 잡는다', async () => {
    const { video } = await open();
    fireEvent.click(screen.getByRole('button', { name: '재생' }));
    act(() => FakeMedia.timeUpdate(video, 24.7));
    fireEvent.focus(within(composer()).getByRole('textbox', { name: '코멘트' }));
    expect(FakeMedia.pauseCount(video)).toBe(1);
    expect(within(composer()).getByTestId('time-chip')).toHaveTextContent('0:24');
    act(() => FakeMedia.timeUpdate(video, 60));
    expect(within(composer()).getByTestId('time-chip')).toHaveTextContent('0:24');
  });

  it('입력칸에 포커스가 있으면 스페이스와 화살표가 영상을 움직이지 않는다(플레이어 단축키가 동작하지 않는다)', async () => {
    const { video } = await open();
    const input = within(composer()).getByRole('textbox', { name: '코멘트' });
    input.focus();
    fireEvent.focus(input);
    const playsBefore = FakeMedia.playCount(video);
    act(() => FakeMedia.timeUpdate(video, 20));
    fireEvent.keyDown(input, { key: ' ' });
    fireEvent.keyDown(input, { key: 'ArrowRight' });
    fireEvent.keyDown(input, { key: 'ArrowLeft' });
    expect(FakeMedia.playCount(video)).toBe(playsBefore);
    expect(FakeMedia.currentTime(video)).toBe(20);
  });

  it('보내면 목록에 넣고 입력칸을 비우며 토스트를 띄운다', async () => {
    const { video, api } = await open();
    act(() => FakeMedia.timeUpdate(video, 24));
    const input = within(composer()).getByRole('textbox', { name: '코멘트' });
    fireEvent.focus(input);
    await type(input, 'PC에서 보내요');
    fireEvent.click(within(composer()).getByRole('button', { name: '코멘트 달기' }));
    expect(await screen.findByText('코멘트를 달았어요')).toBeInTheDocument();
    expect(api.threadBodies).toEqual([{ positionSeconds: 24, content: 'PC에서 보내요' }]);
    expect(positions()).toEqual(['8', '24', '42']);
    expect(input).toHaveValue('');
  });

  it('입력 오류와 거절 문구는 입력 영역 안에 보여 준다', async () => {
    await open({ createThreadResponse: () => HttpResponse.json({ code: 'X' }, { status: 500 }) });
    const input = within(composer()).getByRole('textbox', { name: '코멘트' });
    fireEvent.click(within(composer()).getByRole('button', { name: '코멘트 달기' }));
    expect(await within(composer()).findByText('코멘트를 입력해 주세요')).toBeInTheDocument();
    await type(input, '글');
    fireEvent.click(within(composer()).getByRole('button', { name: '코멘트 달기' }));
    expect(await within(composer()).findByRole('alert')).toHaveTextContent('문제가 생겨 처리하지 못했어요');
    expect(input).toHaveValue('글');
  });

  it('"답하기"를 누르면 입력 영역 위에 "0:42 스레드에 답하는 중"을 보여 주고 재생 위치가 바뀌어도 그대로다. 라벨은 "답", 버튼은 "답 달기"', async () => {
    const { video, api } = await open();
    const at42 = () => threadsNow().find((n) => n.dataset.position === '42')!;
    fireEvent.click(within(at42()).getByTestId('thread-toggle'));
    fireEvent.click(within(at42()).getByRole('button', { name: '답하기' }));
    expect(within(composer()).getByTestId('reply-target')).toHaveTextContent('0:42 스레드에 답하는 중');
    act(() => FakeMedia.timeUpdate(video, 99));
    expect(within(composer()).getByTestId('reply-target')).toHaveTextContent('0:42 스레드에 답하는 중');
    expect(within(composer()).queryByTestId('time-chip')).not.toBeInTheDocument();
    const input = within(composer()).getByRole('textbox', { name: '답' });
    await type(input, '네, 맞아요');
    fireEvent.click(within(composer()).getByRole('button', { name: '답 달기' }));
    expect(await screen.findByText('답을 달았어요')).toBeInTheDocument();
    expect(api.replies).toEqual([{ threadId: 501, content: '네, 맞아요' }]);
    expect(within(at42()).getAllByTestId('comment')).toHaveLength(3);
    // 보낸 뒤에는 다시 새 코멘트 입력으로 돌아간다
    expect(within(composer()).getByRole('textbox', { name: '코멘트' })).toBeInTheDocument();
    expect(within(composer()).queryByTestId('reply-target')).not.toBeInTheDocument();
  });
});

describe('휴대폰: 시트를 열 때의 포커스', () => {
  it('새 코멘트 시트를 열면 입력칸이 포커스를 받는다(닫기 버튼이 아니다)', async () => {
    await open();
    fireEvent.click(commentButton());
    const dialog = await sheet('코멘트');
    const input = within(dialog).getByRole('textbox', { name: '코멘트' });
    await waitFor(() => expect(input).toHaveFocus());
    expect(within(dialog).getByRole('button', { name: '닫기' })).not.toHaveFocus();
  });

  it('답하기로 열어도 입력칸이 포커스를 받는다', async () => {
    await open();
    const at42 = () => threadsNow().find((n) => n.dataset.position === '42')!;
    fireEvent.click(within(at42()).getByTestId('thread-toggle'));
    fireEvent.click(within(at42()).getByRole('button', { name: '답하기' }));
    const dialog = await sheet('답');
    await waitFor(() => expect(within(dialog).getByRole('textbox', { name: '답' })).toHaveFocus());
  });

  it('시트를 닫으면 포커스가 연 버튼으로 돌아간다', async () => {
    await open();
    commentButton().focus();
    fireEvent.click(commentButton());
    const dialog = await sheet('코멘트');
    fireEvent.click(within(dialog).getByRole('button', { name: '닫기' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '코멘트' })).not.toBeInTheDocument());
    await waitFor(() => expect(commentButton()).toHaveFocus());
  });
});

// iOS 사파리는 버튼을 누른 흐름 안에서 focus()를 불러야 키보드를 올린다. 시트의 초기 포커스는 한 프레임 뒤에 가므로,
// 누른 흐름 안에서 숨은 임시 입력칸에 먼저 포커스를 두고, 시트의 입력칸이 포커스를 받으면 치운다
describe('휴대폰: 키보드를 올리는 포커스 (iOS 사파리)', () => {
  const proxy = () => document.querySelector('[data-keyboard-proxy]');

  it('새 코멘트 버튼을 누른 그 자리에서 임시 입력칸이 포커스를 받고, 시트의 입력칸이 받으면 치운다', async () => {
    await open();
    fireEvent.click(commentButton());
    expect(document.activeElement).toBe(proxy());
    const input = within(await sheet('코멘트')).getByRole('textbox', { name: '코멘트' });
    await waitFor(() => expect(input).toHaveFocus());
    expect(proxy()).toBeNull();
  });

  it('답하기를 누른 그 자리에서도 그렇다', async () => {
    await open();
    const at42 = () => threadsNow().find((n) => n.dataset.position === '42')!;
    fireEvent.click(within(at42()).getByTestId('thread-toggle'));
    fireEvent.click(within(at42()).getByRole('button', { name: '답하기' }));
    expect(document.activeElement).toBe(proxy());
    const input = within(await sheet('답')).getByRole('textbox', { name: '답' });
    await waitFor(() => expect(input).toHaveFocus());
    expect(proxy()).toBeNull();
  });

  it('임시 입력칸이 연 버튼으로 기억되지 않는다: 닫으면 포커스가 연 버튼으로 돌아간다', async () => {
    await open();
    fireEvent.click(commentButton());
    const dialog = await sheet('코멘트');
    await waitFor(() => expect(within(dialog).getByRole('textbox', { name: '코멘트' })).toHaveFocus());
    fireEvent.click(within(dialog).getByRole('button', { name: '닫기' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '코멘트' })).not.toBeInTheDocument());
    await waitFor(() => expect(commentButton()).toHaveFocus());
  });
});
