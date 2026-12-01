import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/apiError';
import { renderWithRouter } from '../test/renderWithRouter';
import { ActionError } from './ActionError';
import { EmptyState } from './EmptyState';
import { LoadFailed } from './LoadFailed';
import { Missing } from './Missing';
import { useDelayedVisible } from './useDelayedVisible';

// DESIGN.md 9번 "상태 표현"

afterEach(() => {
  vi.useRealTimers();
});

describe('뼈대 화면을 보일 때(처음 불러올 때)', () => {
  async function advance(ms: number) {
    await act(async () => {
      vi.advanceTimersByTime(ms);
    });
  }

  it('300ms 안에 끝나면 보이지 않는다', async () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(({ loading }) => useDelayedVisible(loading), {
      initialProps: { loading: true },
    });
    expect(result.current).toBe(false);
    await advance(299);
    expect(result.current).toBe(false);
    rerender({ loading: false });
    await advance(1_000);
    expect(result.current).toBe(false);
  });

  it('300ms를 넘으면 보인다', async () => {
    vi.useFakeTimers();
    const { result } = renderHook(({ loading }) => useDelayedVisible(loading), { initialProps: { loading: true } });
    await advance(300);
    expect(result.current).toBe(true);
  });

  it('한번 보이면 일찍 끝나도 최소 500ms 동안 보인다', async () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(({ loading }) => useDelayedVisible(loading), {
      initialProps: { loading: true },
    });
    await advance(300); // 보이기 시작
    await advance(100);
    rerender({ loading: false }); // 400ms에 끝남
    await advance(399);
    expect(result.current).toBe(true); // 보인 지 499ms
    await advance(1);
    expect(result.current).toBe(false); // 보인 지 500ms
  });

  it('500ms보다 오래 걸리면 끝나는 즉시 사라진다', async () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(({ loading }) => useDelayedVisible(loading), {
      initialProps: { loading: true },
    });
    await advance(1_000);
    rerender({ loading: false });
    await advance(0);
    expect(result.current).toBe(false);
  });

  it('처음부터 불러오는 중이 아니면 보이지 않는다', () => {
    const { result } = renderHook(() => useDelayedVisible(false));
    expect(result.current).toBe(false);
  });
});

describe('화면을 불러오지 못함', () => {
  it('"불러오지 못했어요", 원인 한 줄(공통 문구), "다시 불러오기" 보조 버튼을 보여 준다', () => {
    const onRetry = vi.fn();
    render(<LoadFailed error={new ApiError({ kind: 'http', status: 503, code: 'SERVER_BUSY' })} onRetry={onRetry} />);
    expect(screen.getByRole('heading', { name: '불러오지 못했어요' })).toBeInTheDocument();
    expect(screen.getByText('지금 사용하는 사람이 많아요. 잠시 뒤 다시 시도해 주세요')).toBeInTheDocument();
    const retry = screen.getByRole('button', { name: '다시 불러오기' });
    expect(retry).toHaveAttribute('data-variant', 'secondary');
    fireEvent.click(retry);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('다시 불러오는 동안 버튼에 스피너를 붙이고 다시 부르지 않는다', async () => {
    let finish = () => {};
    const onRetry = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    render(<LoadFailed error={new ApiError({ kind: 'network', status: null, code: null })} onRetry={onRetry} />);
    expect(screen.getByText('인터넷 연결을 확인하고 다시 시도해 주세요')).toBeInTheDocument();
    const retry = screen.getByRole('button', { name: '다시 불러오기' });
    fireEvent.click(retry);
    await waitFor(() => expect(retry).toHaveAttribute('aria-busy', 'true'));
    fireEvent.click(retry);
    expect(onRetry).toHaveBeenCalledTimes(1);
    await act(async () => finish());
    await waitFor(() => expect(retry).not.toHaveAttribute('aria-busy'));
  });
});

describe('빈 상태', () => {
  it('제목, 설명, 할 수 있는 행동 버튼 하나를 보여 준다', () => {
    const onUpload = vi.fn();
    render(
      <EmptyState
        title="아직 연습 영상이 없어요"
        description="첫 연습 영상을 올려 보세요"
        action={{ label: '영상 올리기', onClick: onUpload }}
      />,
    );
    expect(screen.getByRole('heading', { name: '아직 연습 영상이 없어요' })).toBeInTheDocument();
    expect(screen.getByText('첫 연습 영상을 올려 보세요')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '영상 올리기' }));
    expect(onUpload).toHaveBeenCalledTimes(1);
  });

  it('할 수 있는 행동이 없으면 버튼이 없다', () => {
    render(<EmptyState title="아직 연습 영상이 없어요" description="디렉터가 영상을 올리면 여기에 보여요" />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});

describe('행동이 실패함', () => {
  it('화면 읽기 프로그램이 바로 읽도록 alert로 오류 문구를 보여 준다', () => {
    render(<ActionError error={new ApiError({ kind: 'http', status: 500, code: null })} />);
    expect(screen.getByRole('alert')).toHaveTextContent('문제가 생겨 처리하지 못했어요. 다시 시도해 주세요');
  });

  it('기능마다 정한 문구를 줄 수 있다', () => {
    render(<ActionError message="파일이 너무 커요" />);
    expect(screen.getByRole('alert')).toHaveTextContent('파일이 너무 커요');
  });
});

describe('없거나 볼 수 없는 자료', () => {
  it('무엇이 없는지 쓰고, 돌아가는 보조 버튼(링크)을 둔다', async () => {
    const { router } = await renderWithRouter(
      <Missing title="찾을 수 없는 영상이에요" back={{ label: '공연으로 돌아가기', href: '/teams/7/performances' }} />,
    );
    expect(await screen.findByRole('heading', { name: '찾을 수 없는 영상이에요' })).toBeInTheDocument();
    const back = screen.getByRole('link', { name: '공연으로 돌아가기' });
    expect(back).toHaveAttribute('data-variant', 'secondary');
    fireEvent.click(back);
    await waitFor(() => expect(router.state.location.pathname).toBe('/teams/7/performances'));
  });
});
