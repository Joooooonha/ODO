import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAppRouter } from './router';

// DESIGN.md 9번 "오류": 인터넷 연결이 끊기면 띠로 알리고, 연결되면 사라진다

function setOnline(online: boolean) {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(online);
  window.dispatchEvent(new Event(online ? 'online' : 'offline'));
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('인터넷 연결 끊김 띠', () => {
  it('연결이 끊기면 "인터넷 연결이 끊겼어요"를 보여 주고, 다시 연결되면 사라진다', async () => {
    const router = createAppRouter(createMemoryHistory({ initialEntries: ['/teams/7/performances'] }));
    render(<RouterProvider router={router} />);
    await screen.findByTestId('screen-performances');
    expect(screen.queryByText('인터넷 연결이 끊겼어요')).not.toBeInTheDocument();

    act(() => setOnline(false));
    const banner = screen.getByText('인터넷 연결이 끊겼어요');
    // 화면 읽기 프로그램이 읽도록 알린다(DESIGN.md 11번 "바뀌는 내용")
    expect(banner.closest('[role="status"]')).not.toBeNull();

    act(() => setOnline(true));
    expect(screen.queryByText('인터넷 연결이 끊겼어요')).not.toBeInTheDocument();
  });

  it('처음부터 연결이 없으면 바로 보여 준다', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const router = createAppRouter(createMemoryHistory({ initialEntries: ['/'] }));
    render(<RouterProvider router={router} />);
    await screen.findByTestId('screen-home');
    expect(screen.getByText('인터넷 연결이 끊겼어요')).toBeInTheDocument();
  });
});
