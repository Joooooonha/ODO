import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { showToast, Toaster } from './toast';

// DESIGN.md 6번 "토스트": 3초, 행동 버튼이 있으면 5초. aria-live="polite"

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

async function advance(ms: number) {
  await act(async () => {
    vi.advanceTimersByTime(ms);
  });
}

describe('토스트', () => {
  it('어디서든 띄울 수 있고, 화면 읽기 프로그램이 읽는 영역(aria-live="polite")에 보인다', () => {
    render(<Toaster />);
    act(() => showToast('영상을 올렸어요'));
    const message = screen.getByText('영상을 올렸어요');
    expect(message.closest('[aria-live="polite"]')).not.toBeNull();
  });

  it('3초 동안 보이고 사라진다', async () => {
    render(<Toaster />);
    act(() => showToast('비밀번호를 복사했어요'));
    await advance(2_999);
    expect(screen.getByText('비밀번호를 복사했어요')).toBeInTheDocument();
    await advance(1_000);
    expect(screen.queryByText('비밀번호를 복사했어요')).not.toBeInTheDocument();
  });

  it('행동 버튼이 있으면 5초 동안 보이고, 누르면 그 행동을 부르고 닫힌다', async () => {
    const onUndo = vi.fn();
    render(<Toaster />);
    act(() => showToast('알림을 지웠어요', { action: { label: '되돌리기', onClick: onUndo } }));
    await advance(1_000);
    fireEvent.click(screen.getByRole('button', { name: '되돌리기' }));
    expect(onUndo).toHaveBeenCalledTimes(1);
    await advance(0);
    expect(screen.queryByText('알림을 지웠어요')).not.toBeInTheDocument();
  });

  it('행동 버튼이 있는 토스트는 5초가 지나면 사라진다', async () => {
    render(<Toaster />);
    act(() => showToast('알림을 지웠어요', { action: { label: '되돌리기', onClick: () => {} } }));
    await advance(4_999);
    expect(screen.getByText('알림을 지웠어요')).toBeInTheDocument();
    await advance(1_000);
    expect(screen.queryByText('알림을 지웠어요')).not.toBeInTheDocument();
  });
});
