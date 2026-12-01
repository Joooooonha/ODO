import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { useRouter } from '@tanstack/react-router';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { renderWithRouter } from '../../test/renderWithRouter';
import { Form, useOdoForm } from './Form';
import { LeaveGuard } from './LeaveGuard';
import { TextField } from './TextField';

// DESIGN.md 9번 "화면을 떠날 때": 입력한 내용이 있는데 떠나려 하면 "쓰던 내용을 버릴까요?"("취소", "버리기").
// 입력한 내용이 없으면 묻지 않는다. 브라우저의 뒤로 가기는 e2e/form.spec.ts에서 확인한다

function Screen({ dirty }: { dirty: boolean }) {
  const router = useRouter();
  return (
    <>
      <LeaveGuard when={dirty} />
      <button type="button" onClick={() => void router.navigate({ href: '/teams/7/schedules' })}>
        다른 화면으로
      </button>
    </>
  );
}

async function leave() {
  fireEvent.click(await screen.findByRole('button', { name: '다른 화면으로' }));
}

describe('쓰던 내용 버리기 확인', () => {
  it('입력한 내용이 없으면 묻지 않고 떠난다', async () => {
    const { router } = await renderWithRouter(<Screen dirty={false} />, { path: '/teams/7/schedules/new' });
    await leave();
    await waitFor(() => expect(router.state.location.pathname).toBe('/teams/7/schedules'));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('입력한 내용이 있으면 떠나기 전에 묻는다', async () => {
    const { router } = await renderWithRouter(<Screen dirty />, { path: '/teams/7/schedules/new' });
    await leave();
    const dialog = await screen.findByRole('alertdialog', { name: '쓰던 내용을 버릴까요?' });
    expect(within(dialog).getByRole('button', { name: '취소' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: '버리기' })).toHaveAttribute('data-variant', 'danger');
    expect(router.state.location.pathname).toBe('/teams/7/schedules/new');
  });

  it('"취소"를 누르면 그 화면에 남는다', async () => {
    const { router } = await renderWithRouter(<Screen dirty />, { path: '/teams/7/schedules/new' });
    await leave();
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: '취소' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(router.state.location.pathname).toBe('/teams/7/schedules/new');
  });

  it('"버리기"를 누르면 떠난다', async () => {
    const { router } = await renderWithRouter(<Screen dirty />, { path: '/teams/7/schedules/new' });
    await leave();
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: '버리기' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/teams/7/schedules'));
  });
});

// 입력 화면이 따르는 약속: when={isDirty}만 두고, 저장에 성공해 보내는 이동에 ignoreBlocker를 준다(PR 26 리뷰)
const saveSchema = z.object({ title: z.string() });

function SaveScreen({ save }: { save: () => Promise<void> }) {
  const router = useRouter();
  const form = useOdoForm({ schema: saveSchema, defaultValues: { title: '' } });
  const { isDirty } = form.formState;
  const [failed, setFailed] = useState(false);

  async function submit() {
    try {
      await save();
    } catch {
      setFailed(true);
      return;
    }
    await router.navigate({ href: '/teams/7/schedules/5', ignoreBlocker: true });
  }

  return (
    <Form form={form} onSubmit={submit}>
      <LeaveGuard when={isDirty} />
      <TextField name="title" label="제목" />
      <button type="submit">저장</button>
      <button type="button" onClick={() => void router.navigate({ href: '/teams/7/schedules' })}>
        다른 화면으로
      </button>
      {failed && <p>저장하지 못했어요</p>}
    </Form>
  );
}

async function typeAndSave(save: () => Promise<void>) {
  const result = await renderWithRouter(<SaveScreen save={save} />, { path: '/teams/7/schedules/new' });
  fireEvent.change(await screen.findByLabelText('제목'), { target: { value: '정기 연습' } });
  fireEvent.click(screen.getByRole('button', { name: '저장' }));
  return result;
}

describe('저장하는 화면', () => {
  it('저장에 성공해 이동할 때는 묻지 않는다', async () => {
    const { router } = await typeAndSave(() => Promise.resolve());
    await waitFor(() => expect(router.state.location.pathname).toBe('/teams/7/schedules/5'));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('저장에 실패한 뒤에는 떠날 때 여전히 묻는다', async () => {
    const { router } = await typeAndSave(() => Promise.reject(new Error('500')));
    expect(await screen.findByText('저장하지 못했어요')).toBeInTheDocument();
    await leave();
    expect(await screen.findByRole('alertdialog', { name: '쓰던 내용을 버릴까요?' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/teams/7/schedules/new');
  });
});
