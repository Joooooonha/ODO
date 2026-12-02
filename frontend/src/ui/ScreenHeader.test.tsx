import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithRouter } from '../test/renderWithRouter';
import { ScreenHeader } from './ScreenHeader';

// DESIGN.md 6번 "상단 바", 02_TeamSpace_spec.md "하위 화면의 뒤로 버튼"

describe('하위 화면의 상단 바', () => {
  it('왼쪽에 "뒤로" 아이콘 버튼과 제목을 둔다', async () => {
    await renderWithRouter(<ScreenHeader title="팀 만들기" fallback="/teams" />, { path: '/teams/new' });
    expect(await screen.findByRole('button', { name: '뒤로' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: '팀 만들기' })).toBeInTheDocument();
  });

  it('제목이 없으면 뒤로 버튼만 있다', async () => {
    await renderWithRouter(<ScreenHeader fallback="/" />, { path: '/invite/abc' });
    await screen.findByRole('button', { name: '뒤로' });
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
  });

  it('앱 안의 앞 화면이 있으면 그리로 간다', async () => {
    const { router } = await renderWithRouter(<ScreenHeader fallback="/teams" />, { path: '/notifications' });
    await act(async () => void router.navigate({ href: '/teams/new' }));
    fireEvent.click(screen.getByRole('button', { name: '뒤로' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/notifications'));
  });

  it('앞 화면이 없으면(링크로 바로 들어옴) 정해 둔 화면으로 간다', async () => {
    const { router } = await renderWithRouter(<ScreenHeader fallback="/teams" />, { path: '/teams/new' });
    fireEvent.click(await screen.findByRole('button', { name: '뒤로' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/teams'));
  });
});

describe('하위 화면 상단 바의 오른쪽 자리(공연 상세의 더 보기)', () => {
  it('action을 주면 상단 바 오른쪽 끝에 둔다', async () => {
    await renderWithRouter(
      <ScreenHeader
        title="2026 정기공연"
        fallback="/teams/7/performances"
        action={<button type="button">더 보기</button>}
      />,
      { path: '/teams/7/performances/3/videos' },
    );
    const header = await screen.findByTestId('page-header');
    const action = screen.getByRole('button', { name: '더 보기' });
    expect(header).toContainElement(action);
    expect(action.parentElement).toHaveAttribute('data-slot', 'action');
  });

  it('action이 없으면 그 자리를 두지 않는다', async () => {
    await renderWithRouter(<ScreenHeader title="팀 만들기" fallback="/teams" />, { path: '/teams/new' });
    await screen.findByTestId('page-header');
    expect(document.querySelector('[data-slot="action"]')).toBeNull();
  });
});
