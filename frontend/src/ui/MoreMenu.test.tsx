import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { setViewportWidth } from '../test/viewport';
import { ConfirmDialog } from './ConfirmDialog';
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
    // 행동은 메뉴가 다 닫힌 뒤에 부른다(PR 25 리뷰)
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
    await waitFor(() => expect(onEdit).toHaveBeenCalledTimes(1));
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
    // 행동은 시트가 다 닫힌 뒤에 부른다(PR 25 리뷰)
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(onDelete).toHaveBeenCalledTimes(1));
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

// 더 보기 → 위험한 행동 → 확인 대화상자(메뉴는 닫힌다). DESIGN.md 6번 "더 보기 메뉴", "시트와 대화상자"(PR 25 리뷰)
function DeleteFlow() {
  const [confirmOpen, setConfirmOpen] = useState(false);
  return (
    <>
      <MoreMenu items={[{ label: '삭제', onSelect: () => setConfirmOpen(true), danger: true }]} />
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="이 영상을 삭제할까요?"
        confirmLabel="삭제"
        onConfirm={() => setConfirmOpen(false)}
      />
    </>
  );
}

describe.each([
  ['PC(1024px 이상)', 1280],
  ['휴대폰(1024px 미만)', 375],
])('%s: 더 보기에서 연 확인 대화상자', (_, width) => {
  async function openConfirmFromMenu() {
    setViewportWidth(width);
    render(<DeleteFlow />);
    openMenu();
    const deleteItem =
      width >= 1024
        ? await screen.findByRole('menuitem', { name: '삭제' })
        : within(await screen.findByRole('dialog', { name: '더 보기' })).getByRole('button', { name: '삭제' });
    fireEvent.click(deleteItem);
    return screen.findByRole('alertdialog', { name: '이 영상을 삭제할까요?' });
  }

  it('처음 포커스는 "취소"이고, 메뉴가 닫히며 포커스를 가져가지 않는다', async () => {
    const dialog = await openConfirmFromMenu();
    const cancel = within(dialog).getByRole('button', { name: '취소' });
    await waitFor(() => expect(cancel).toHaveFocus());
    // 메뉴가 닫히며 돌려놓는 포커스가 늦게 와도 "취소"에 그대로 있어야 한다
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(cancel).toHaveFocus();
  });

  it('"취소"로 닫으면 포커스는 "더 보기" 버튼으로 돌아간다', async () => {
    const dialog = await openConfirmFromMenu();
    const cancel = within(dialog).getByRole('button', { name: '취소' });
    await waitFor(() => expect(cancel).toHaveFocus());
    fireEvent.click(cancel);
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByRole('button', { name: '더 보기' })).toHaveFocus());
  });

  it('Esc로 닫아도 포커스는 "더 보기" 버튼으로 돌아간다', async () => {
    const dialog = await openConfirmFromMenu();
    await waitFor(() => expect(within(dialog).getByRole('button', { name: '취소' })).toHaveFocus());
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByRole('button', { name: '더 보기' })).toHaveFocus());
  });
});
