import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { renderForm } from '../../test/renderForm';
import { DateField } from './DateField';
import { DurationField } from './DurationField';
import { TimeField } from './TimeField';
import { timeValue } from './timeValue';

// DESIGN.md 6번 "날짜와 시각 입력": 날짜는 브라우저 기본 날짜 입력, 시각은 시와 분 고르기 칸 두 개(12시간 표기, 10분 단위),
// 연습 시간은 고르기 칸 하나(30분 ~ 24시간)

async function submitAndGet(onSubmit: ReturnType<typeof renderForm>['onSubmit']) {
  fireEvent.click(screen.getByRole('button', { name: '저장' }));
  await waitFor(() => expect(onSubmit).toHaveBeenCalled());
  return onSubmit.mock.calls[0]![0] as Record<string, unknown>;
}

describe('날짜', () => {
  const schema = z.object({ date: z.string().min(1, '날짜를 골라 주세요') });

  it('라벨이 이름인 type="date" 칸이고, YYYY-MM-DD 값을 넘긴다', async () => {
    const { onSubmit } = renderForm(schema, { date: '' }, <DateField name="date" label="날짜" />);
    const input = screen.getByLabelText('날짜');
    expect(input).toHaveAttribute('type', 'date');
    fireEvent.change(input, { target: { value: '2026-11-27' } });
    expect(await submitAndGet(onSubmit)).toEqual({ date: '2026-11-27' });
  });

  it('오류를 칸 아래에 보여 준다', async () => {
    renderForm(schema, { date: '' }, <DateField name="date" label="날짜" />);
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('날짜를 골라 주세요');
    expect(screen.getByLabelText('날짜')).toHaveAttribute('aria-invalid', 'true');
  });
});

describe('시각', () => {
  const schema = z.object({ time: z.string() });

  it('라벨이 이름인 묶음 안에 시와 분 고르기 칸이 있다', () => {
    renderForm(schema, { time: '19:00' }, <TimeField name="time" label="시작 시각" />);
    const group = screen.getByRole('group', { name: '시작 시각' });
    expect(within(group).getByRole('combobox', { name: '시' })).toBeInTheDocument();
    expect(within(group).getByRole('combobox', { name: '분' })).toBeInTheDocument();
  });

  it('시는 오전 12시부터 오후 11시까지 12시간 표기다', () => {
    renderForm(schema, { time: '19:00' }, <TimeField name="time" label="시작 시각" />);
    const hours = within(screen.getByRole('combobox', { name: '시' }))
      .getAllByRole('option')
      .map((option) => option.textContent);
    expect(hours).toHaveLength(24);
    expect(hours[0]).toBe('오전 12시');
    expect(hours[1]).toBe('오전 1시');
    expect(hours[12]).toBe('오후 12시');
    expect(hours[23]).toBe('오후 11시');
  });

  it('분은 00, 10, 20, 30, 40, 50만 고를 수 있다', () => {
    renderForm(schema, { time: '19:00' }, <TimeField name="time" label="시작 시각" />);
    const minutes = within(screen.getByRole('combobox', { name: '분' }))
      .getAllByRole('option')
      .map((option) => option.textContent);
    expect(minutes).toEqual(['00분', '10분', '20분', '30분', '40분', '50분']);
  });

  it('기본값을 시와 분으로 나눠 보여 주고, 고른 값을 HH:mm으로 넘긴다', async () => {
    const { onSubmit } = renderForm(schema, { time: '19:30' }, <TimeField name="time" label="시작 시각" />);
    expect(screen.getByRole('combobox', { name: '시' })).toHaveDisplayValue('오후 7시');
    expect(screen.getByRole('combobox', { name: '분' })).toHaveDisplayValue('30분');
    fireEvent.change(screen.getByRole('combobox', { name: '시' }), { target: { value: '9' } });
    fireEvent.change(screen.getByRole('combobox', { name: '분' }), { target: { value: '50' } });
    expect(await submitAndGet(onSubmit)).toEqual({ time: '09:50' });
  });
});

describe('고르지 않은 시각(PR 26 리뷰)', () => {
  const schema = z.object({ time: timeValue });

  function renderEmpty() {
    return renderForm(schema, { time: '' }, <TimeField name="time" label="시작 시각" />);
  }

  it('분을 먼저 고르면 시는 비어 있고, 저장하면 "시를 골라 주세요"를 보여 주며 넘기지 않는다', async () => {
    const { onSubmit } = renderEmpty();
    fireEvent.change(screen.getByRole('combobox', { name: '분' }), { target: { value: '30' } });
    expect(screen.getByRole('combobox', { name: '시' })).toHaveValue('');
    expect(screen.getByRole('combobox', { name: '분' })).toHaveDisplayValue('30분');
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('시를 골라 주세요');
    expect(onSubmit).not.toHaveBeenCalled();

    fireEvent.change(screen.getByRole('combobox', { name: '시' }), { target: { value: '19' } });
    expect(await submitAndGet(onSubmit)).toEqual({ time: '19:30' });
  });

  it('시를 먼저 고르면 분은 00분으로 채운다', async () => {
    const { onSubmit } = renderEmpty();
    fireEvent.change(screen.getByRole('combobox', { name: '시' }), { target: { value: '19' } });
    expect(screen.getByRole('combobox', { name: '분' })).toHaveDisplayValue('00분');
    expect(await submitAndGet(onSubmit)).toEqual({ time: '19:00' });
  });

  it('아무것도 고르지 않고 저장하면 "시를 골라 주세요"를 보여 준다', async () => {
    const { onSubmit } = renderEmpty();
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('시를 골라 주세요');
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

describe('연습 시간', () => {
  const schema = z.object({ minutes: z.number() });

  it('30분부터 24시간까지 30분 단위로 고른다', () => {
    renderForm(schema, { minutes: 120 }, <DurationField name="minutes" label="연습 시간" />);
    const options = within(screen.getByRole('combobox', { name: '연습 시간' }))
      .getAllByRole('option')
      .map((option) => option.textContent);
    expect(options).toHaveLength(48);
    expect(options.slice(0, 4)).toEqual(['30분', '1시간', '1시간 30분', '2시간']);
    expect(options.at(-1)).toBe('24시간');
  });

  it('고른 값을 분 단위 숫자로 넘긴다', async () => {
    const { onSubmit } = renderForm(schema, { minutes: 120 }, <DurationField name="minutes" label="연습 시간" />);
    expect(screen.getByRole('combobox', { name: '연습 시간' })).toHaveDisplayValue('2시간');
    fireEvent.change(screen.getByRole('combobox', { name: '연습 시간' }), { target: { value: '90' } });
    expect(await submitAndGet(onSubmit)).toEqual({ minutes: 90 });
  });
});
