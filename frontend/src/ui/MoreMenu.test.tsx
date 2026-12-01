import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { setViewportWidth } from '../test/viewport';
import { MoreMenu } from './MoreMenu';

// DESIGN.md 6번 "더 보기 메뉴": 휴대폰은 시트에 행 목록, PC(1024px 이상)는 버튼 바로 아래 팝오버

function renderMenu() {
  const onEdit = vi.fn();
  const onDelete = vi.fn();
  render(
    <MoreMenu
      items={[
        // 위험한 행동을 앞에 넘겨도 맨 아래에 둔다
        { label: '삭제', onSelect: onDelete, danger: true },
        { label: '정보 수정', onSelect: onEdit },
      ]}
    />,
  );
  return { onEdit, onDelete };
}

function openMenu() {
  fireEvent.click(screen.getByRole('button', { name: '더 보기' }));
}

describe('PC(1024px 이상): 팝오버 메뉴', () => {
  it('"더 보기" 버튼으로 메뉴를 열고, 위험한 행동은 맨 아래에 위험 표시로 둔다', async () => {
    setViewportWidth(1280);
    renderMenu();
    openMenu();
    const menu = await screen.findByRole('menu');
    const items = within(menu).getAllByRole('menuitem');
    expect(items.map((item) => item.textContent)).toEqual(['정보 수정', '삭제']);
    expect(items[1]).toHaveAttribute('data-danger', 'true');
  });

  it('항목을 고르면 그 행동을 부르고 메뉴를 닫는다', async () => {
    setViewportWidth(1280);
    const { onEdit } = renderMenu();
    openMenu();
    fireEvent.click(await screen.findByRole('menuitem', { name: '정보 수정' }));
    expect(onEdit).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
  });

  it('Esc를 누르면 아무것도 하지 않고 닫는다', async () => {
    setViewportWidth(1280);
    const { onEdit, onDelete } = renderMenu();
    openMenu();
    const menu = await screen.findByRole('menu');
    fireEvent.keyDown(menu, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
    expect(onEdit).not.toHaveBeenCalled();
    expect(onDelete).not.toHaveBeenCalled();
  });
});

describe('휴대폰(1024px 미만): 시트', () => {
  it('"더 보기" 버튼으로 "더 보기" 시트를 열고, 위험한 행동은 맨 아래에 둔다', async () => {
    setViewportWidth(375);
    renderMenu();
    openMenu();
    const sheet = await screen.findByRole('dialog', { name: '더 보기' });
    const buttons = within(sheet)
      .getAllByRole('button')
      .filter((button) => button.textContent === '정보 수정' || button.textContent === '삭제');
    expect(buttons.map((button) => button.textContent)).toEqual(['정보 수정', '삭제']);
    expect(buttons[1]).toHaveAttribute('data-danger', 'true');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('항목을 고르면 그 행동을 부르고 시트를 닫는다', async () => {
    setViewportWidth(375);
    const { onDelete } = renderMenu();
    openMenu();
    const sheet = await screen.findByRole('dialog', { name: '더 보기' });
    fireEvent.click(within(sheet).getByRole('button', { name: '삭제' }));
    expect(onDelete).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('Esc를 누르면 아무것도 하지 않고 닫는다', async () => {
    setViewportWidth(375);
    const { onEdit, onDelete } = renderMenu();
    openMenu();
    await screen.findByRole('dialog', { name: '더 보기' });
    await waitFor(() => expect(document.activeElement).not.toBe(document.body));
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(onEdit).not.toHaveBeenCalled();
    expect(onDelete).not.toHaveBeenCalled();
  });
});
