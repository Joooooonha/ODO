import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { renderForm } from '../../test/renderForm';
import { TextArea } from './TextArea';
import { TextField } from './TextField';

// DESIGN.md 6번 "입력칸": 앞뒤 공백은 보내기 전에 지운다. 제출할 때 오류가 있으면 첫 오류 칸으로 포커스를 옮긴다

const schema = z.object({
  title: z.string().min(1, '제목을 입력해 주세요').max(50, '50자까지 쓸 수 있어요'),
  memo: z.string().max(300),
});

function fields() {
  return (
    <>
      <TextField name="title" label="제목" placeholder="후렴 동작 정리" maxLength={50} />
      <TextArea name="memo" label="메모" placeholder="준비물이나 공지" maxLength={300} />
    </>
  );
}

async function submit() {
  fireEvent.click(screen.getByRole('button', { name: '저장' }));
}

describe('폼', () => {
  it('보내기 전에 모든 글 칸의 앞뒤 공백을 지운다', async () => {
    const { onSubmit } = renderForm(schema, { title: '', memo: '' }, fields());
    fireEvent.change(screen.getByLabelText('제목'), { target: { value: '  후렴 연습  ' } });
    fireEvent.change(screen.getByLabelText('메모'), { target: { value: '\n물 챙기기 \n' } });
    await submit();
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0]![0]).toEqual({ title: '후렴 연습', memo: '물 챙기기' });
  });

  it('공백만 입력하면 빈 칸으로 보고 검사한다', async () => {
    const { onSubmit } = renderForm(schema, { title: '', memo: '' }, fields());
    fireEvent.change(screen.getByLabelText('제목'), { target: { value: '   ' } });
    await submit();
    expect(await screen.findByText('제목을 입력해 주세요')).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('제출할 때 오류가 있으면 첫 오류 칸으로 포커스를 옮긴다', async () => {
    const twoRequired = z.object({
      title: z.string().min(1, '제목을 입력해 주세요'),
      memo: z.string().min(1, '메모를 입력해 주세요'),
    });
    renderForm(twoRequired, { title: '', memo: '' }, fields());
    await submit();
    await waitFor(() => expect(screen.getByLabelText('제목')).toHaveFocus());
  });

  it('오류가 난 칸을 고치면 오류가 사라진다', async () => {
    renderForm(schema, { title: '', memo: '' }, fields());
    await submit();
    expect(await screen.findByText('제목을 입력해 주세요')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('제목'), { target: { value: '후렴' } });
    await waitFor(() => expect(screen.queryByText('제목을 입력해 주세요')).not.toBeInTheDocument());
  });

  it('브라우저 기본 검사 말풍선을 쓰지 않는다(noValidate)', () => {
    const { container } = renderForm(schema, { title: '', memo: '' }, fields());
    expect(container.querySelector('form')).toHaveAttribute('novalidate');
  });
});
