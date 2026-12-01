import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithRouter } from '../test/renderWithRouter';
import { LinkTabs, StateTabs } from './Tabs';

// DESIGN.md 6번 "화면 안 탭": 주소가 바뀌는 탭은 링크 목록, 내용만 바뀌는 탭만 tablist

const PERFORMANCE_TABS = [
  { label: '영상', href: '/teams/7/performances/3/videos' },
  { label: '곡', href: '/teams/7/performances/3/songs' },
  { label: '명단', href: '/teams/7/performances/3/members' },
];

describe('주소가 바뀌는 탭', () => {
  it('이름 붙은 nav 안의 링크이고, 지금 주소의 탭에 aria-current="page"를 붙인다', async () => {
    await renderWithRouter(<LinkTabs label="공연 메뉴" items={PERFORMANCE_TABS} />, {
      path: '/teams/7/performances/3/songs',
    });
    const nav = await screen.findByRole('navigation', { name: '공연 메뉴' });
    const links = within(nav).getAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual(['영상', '곡', '명단']);
    expect(within(nav).getByRole('link', { name: '곡' })).toHaveAttribute('aria-current', 'page');
    expect(within(nav).getByRole('link', { name: '영상' })).not.toHaveAttribute('aria-current');
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
  });

  it('탭을 누르면 그 주소로 가고 선택이 옮겨 간다', async () => {
    const { router } = await renderWithRouter(<LinkTabs label="공연 메뉴" items={PERFORMANCE_TABS} />, {
      path: '/teams/7/performances/3/videos',
    });
    fireEvent.click(await screen.findByRole('link', { name: '명단' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/teams/7/performances/3/members'));
    await waitFor(() => expect(screen.getByRole('link', { name: '명단' })).toHaveAttribute('aria-current', 'page'));
  });
});

describe('내용만 바뀌는 탭', () => {
  function renderStateTabs(onChange = vi.fn()) {
    render(
      <StateTabs
        label="일정 보기"
        value="upcoming"
        onValueChange={onChange}
        items={[
          { value: 'upcoming', label: '예정' },
          { value: 'done', label: '완료' },
        ]}
      />,
    );
    return onChange;
  }

  it('tablist와 tab이고, 고른 탭에 aria-selected를 붙인다', () => {
    renderStateTabs();
    const list = screen.getByRole('tablist', { name: '일정 보기' });
    expect(within(list).getByRole('tab', { name: '예정' })).toHaveAttribute('aria-selected', 'true');
    expect(within(list).getByRole('tab', { name: '완료' })).toHaveAttribute('aria-selected', 'false');
  });

  it('탭을 누르면 그 값을 알린다', () => {
    const onChange = renderStateTabs();
    fireEvent.click(screen.getByRole('tab', { name: '완료' }));
    expect(onChange).toHaveBeenCalledWith('done');
  });
});
