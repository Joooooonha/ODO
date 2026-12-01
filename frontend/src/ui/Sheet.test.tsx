import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Button } from './Button';
import { ConfirmDialog } from './ConfirmDialog';
import { Sheet } from './Sheet';

// DESIGN.md 6번 "시트와 대화상자". 휴대폰의 시트와 PC의 대화상자는 같은 부품이고 모양만 화면 너비로 바뀐다(e2e/components.spec.ts)

function SheetDemo({ onBack }: { onBack?: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        연습실 고르기
      </Button>
      <Sheet open={open} onOpenChange={setOpen} title="연습실 고르기" onBack={onBack}>
        <Button variant="secondary">강남 연습실</Button>
      </Sheet>
    </>
  );
}

async function openSheet() {
  fireEvent.click(screen.getByRole('button', { name: '연습실 고르기' }));
  return screen.findByRole('dialog', { name: '연습실 고르기' });
}

describe('시트', () => {
  it('제목을 이름으로 하는 대화상자로 열리고, 포커스가 안으로 들어간다', async () => {
    render(<SheetDemo />);
    const sheet = await openSheet();
    await waitFor(() => expect(sheet).toContainElement(document.activeElement as HTMLElement));
  });

  it('Esc를 누르면 닫히고, 포커스는 연 버튼으로 돌아간다', async () => {
    render(<SheetDemo />);
    const sheet = await openSheet();
    await waitFor(() => expect(sheet).toContainElement(document.activeElement as HTMLElement));
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: '연습실 고르기' })).toHaveFocus();
  });

  it('뒤를 가린 바탕을 누르면 닫힌다', async () => {
    render(<SheetDemo />);
    await openSheet();
    fireEvent.click(screen.getByTestId('overlay-backdrop'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('위쪽 손잡이는 화면 읽기 프로그램에서 숨긴다', async () => {
    render(<SheetDemo />);
    const sheet = await openSheet();
    expect(within(sheet).getByTestId('sheet-handle')).toHaveAttribute('aria-hidden', 'true');
  });

  it('닫기 아이콘 버튼으로 닫을 수 있다', async () => {
    render(<SheetDemo />);
    const sheet = await openSheet();
    fireEvent.click(within(sheet).getByRole('button', { name: '닫기' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('시트 안의 다음 단계에서는 왼쪽 위에 뒤로 버튼을 두고, 누르면 onBack을 부른다(시트는 닫지 않는다)', async () => {
    const onBack = vi.fn();
    render(<SheetDemo onBack={onBack} />);
    const sheet = await openSheet();
    fireEvent.click(within(sheet).getByRole('button', { name: '뒤로' }));
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('다음 단계가 아니면 뒤로 버튼이 없다', async () => {
    render(<SheetDemo />);
    const sheet = await openSheet();
    expect(within(sheet).queryByRole('button', { name: '뒤로' })).not.toBeInTheDocument();
  });
});

function ConfirmDemo({ onConfirm, pending = false }: { onConfirm: () => void; pending?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="danger" onClick={() => setOpen(true)}>
        삭제
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="이 영상을 삭제할까요?"
        description="삭제하면 되돌릴 수 없어요"
        confirmLabel="삭제"
        onConfirm={onConfirm}
        pending={pending}
      />
    </>
  );
}

async function openConfirm() {
  fireEvent.click(screen.getByRole('button', { name: '삭제' }));
  return screen.findByRole('alertdialog', { name: '이 영상을 삭제할까요?' });
}

describe('확인 대화상자', () => {
  it('제목을 이름으로 하는 alertdialog이고, "취소"와 행동 이름 버튼이 있다', async () => {
    render(<ConfirmDemo onConfirm={() => {}} />);
    const dialog = await openConfirm();
    expect(dialog).toHaveAccessibleDescription('삭제하면 되돌릴 수 없어요');
    expect(within(dialog).getByRole('button', { name: '취소' })).toHaveAttribute('data-variant', 'secondary');
    expect(within(dialog).getByRole('button', { name: '삭제' })).toHaveAttribute('data-variant', 'danger');
  });

  it('처음 포커스는 "취소"에 둔다(되돌릴 수 없는 행동을 실수로 누르지 않게)', async () => {
    render(<ConfirmDemo onConfirm={() => {}} />);
    const dialog = await openConfirm();
    await waitFor(() => expect(within(dialog).getByRole('button', { name: '취소' })).toHaveFocus());
  });

  it('"취소"를 누르면 행동 없이 닫힌다', async () => {
    const onConfirm = vi.fn();
    render(<ConfirmDemo onConfirm={onConfirm} />);
    const dialog = await openConfirm();
    fireEvent.click(within(dialog).getByRole('button', { name: '취소' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('행동 버튼을 누르면 onConfirm을 부른다', async () => {
    const onConfirm = vi.fn();
    render(<ConfirmDemo onConfirm={onConfirm} />);
    const dialog = await openConfirm();
    fireEvent.click(within(dialog).getByRole('button', { name: '삭제' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('Esc를 누르면 행동 없이 닫힌다', async () => {
    const onConfirm = vi.fn();
    render(<ConfirmDemo onConfirm={onConfirm} />);
    await openConfirm();
    await act(async () => {
      fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    });
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('요청 중이면 행동 버튼에 스피너를 붙이고 다시 부르지 않는다', async () => {
    const onConfirm = vi.fn();
    render(<ConfirmDemo onConfirm={onConfirm} pending />);
    const dialog = await openConfirm();
    const confirm = within(dialog).getByRole('button', { name: '삭제' });
    expect(confirm).toHaveAttribute('aria-busy', 'true');
    fireEvent.click(confirm);
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
