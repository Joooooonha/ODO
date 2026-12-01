import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { renderForm } from '../../test/renderForm';
import { setViewportWidth } from '../../test/viewport';
import { SelectField } from './SelectField';

// DESIGN.md 6번 "목록에서 고르기": 입력칸 모양에 아래 꺾쇠. 휴대폰은 시트, PC는 칸 바로 아래 팝오버. 고른 행에 체크

const schema = z.object({
  songId: z
    .string()
    .nullable()
    .refine((value) => value !== null, '곡을 골라 주세요'),
});
const options = [
  { value: '1', label: 'Next Level' },
  { value: '2', label: 'Supernova' },
];

function renderSelect(defaultValue: string | null = null) {
  return renderForm(
    schema,
    { songId: defaultValue },
    <SelectField name="songId" label="곡" placeholder="곡 고르기" options={options} />,
  );
}

function trigger() {
  return screen.getByRole('combobox', { name: '곡' });
}

describe.each([
  ['휴대폰', 375],
  ['PC', 1280],
])('%s', (_, width) => {
  it('고르기 전에는 안내 문구를, 고른 뒤에는 고른 항목을 보여 준다', () => {
    setViewportWidth(width);
    renderSelect();
    expect(trigger()).toHaveTextContent('곡 고르기');
  });

  it('기본값이 있으면 그 항목을 보여 준다', () => {
    setViewportWidth(width);
    renderSelect('2');
    expect(trigger()).toHaveTextContent('Supernova');
  });

  it('누르면 목록을 열고, 고른 행에 체크가 있다', async () => {
    setViewportWidth(width);
    renderSelect('2');
    fireEvent.click(trigger());
    const list = await screen.findByRole('listbox');
    const selected = within(list).getByRole('option', { name: 'Supernova' });
    expect(selected).toHaveAttribute('aria-selected', 'true');
    expect(within(selected).getByTestId('option-check')).toBeInTheDocument();
    expect(within(list).getByRole('option', { name: 'Next Level' })).toHaveAttribute('aria-selected', 'false');
  });

  it('항목을 누르면 그 값을 고르고 목록을 닫으며, 폼에 넘긴다', async () => {
    setViewportWidth(width);
    const { onSubmit } = renderSelect();
    fireEvent.click(trigger());
    fireEvent.click(await screen.findByRole('option', { name: 'Next Level' }));
    await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument());
    expect(trigger()).toHaveTextContent('Next Level');
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit.mock.calls[0]![0]).toEqual({ songId: '1' });
  });

  it('고르지 않고 저장하면 칸 아래에 오류를 보여 준다', async () => {
    setViewportWidth(width);
    renderSelect();
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('곡을 골라 주세요');
    expect(trigger()).toHaveAttribute('aria-invalid', 'true');
  });
});

it('휴대폰에서는 라벨을 제목으로 하는 시트로 연다', async () => {
  setViewportWidth(375);
  renderSelect();
  fireEvent.click(trigger());
  const sheet = await screen.findByRole('dialog', { name: '곡' });
  expect(within(sheet).getByRole('listbox')).toBeInTheDocument();
});

it('PC에서는 시트가 아니라 팝오버로 연다', async () => {
  setViewportWidth(1280);
  renderSelect();
  fireEvent.click(trigger());
  await screen.findByRole('listbox');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});
