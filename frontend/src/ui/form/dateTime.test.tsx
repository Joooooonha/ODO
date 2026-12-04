import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { choose, confirm, dialColumn, openDial, optionsOf, selectedOf } from '../../test/dial';
import { renderForm } from '../../test/renderForm';
import { DateField } from './DateField';
import { DurationField } from './DurationField';
import { TimeField } from './TimeField';
import { timeValue } from './timeValue';

// DESIGN.md 6번 "날짜와 시각 입력": 날짜는 브라우저 기본 날짜 입력, 시각(오전과 오후, 시, 10분 단위의 분)과
// 연습 시간(시간, 00분과 30분)은 다이얼 시트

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

describe('빈 날짜 안내', () => {
  const schema = z.object({ date: z.string() });

  it('빈 날짜 칸에는 "날짜 고르기"가 보이고, 값을 넣으면 사라진다', () => {
    renderForm(schema, { date: '' }, <DateField name="date" label="날짜" />);
    expect(screen.getByText('날짜 고르기')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('날짜'), { target: { value: '2026-11-27' } });
    expect(screen.queryByText('날짜 고르기')).not.toBeInTheDocument();
  });
});

describe('시각', () => {
  const schema = z.object({ time: timeValue });

  function renderTime(time: string) {
    return renderForm(schema, { time }, <TimeField name="time" label="시작" />);
  }

  const trigger = () => within(screen.getByRole('group', { name: '시작' })).getByRole('button');
  const open = () => openDial(trigger(), '시작');

  it('라벨 이름을 가진 버튼이고, 19:30을 "오후 7:30"으로 보여 준다', () => {
    renderTime('19:30');
    expect(trigger()).toHaveAccessibleName('시작 오후 7:30');
    expect(trigger()).toHaveTextContent('오후 7:30');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('빈 값은 "시각 고르기"이고, 시트는 오후 7:00이 선택된 채 열린다', () => {
    renderTime('');
    expect(trigger()).toHaveTextContent('시각 고르기');
    const sheet = open();
    expect(selectedOf(sheet, '오전과 오후')).toBe('오후');
    expect(selectedOf(sheet, '시')).toBe('7시');
    expect(selectedOf(sheet, '분')).toBe('00분');
  });

  it('세 열에는 정해진 항목만 정해진 순서로 있다', () => {
    renderTime('19:00');
    const sheet = open();
    expect(optionsOf(sheet, '오전과 오후')).toEqual(['오전', '오후']);
    expect(optionsOf(sheet, '시')).toEqual([12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((hour) => `${hour}시`));
    expect(optionsOf(sheet, '분')).toEqual(['00분', '10분', '20분', '30분', '40분', '50분']);
  });

  it.each([
    ['오전', '12시', '00분', '00:00', '오전 12:00'],
    ['오후', '12시', '30분', '12:30', '오후 12:30'],
    ['오전', '9시', '50분', '09:50', '오전 9:50'],
    ['오후', '11시', '10분', '23:10', '오후 11:10'],
  ])('%s %s %s을 골라 확인하면 %s로 넘긴다', async (half, hour, minute, value, shown) => {
    const { onSubmit } = renderTime('19:00');
    const sheet = open();
    choose(sheet, '오전과 오후', half);
    choose(sheet, '시', hour);
    choose(sheet, '분', minute);
    confirm(sheet);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger()).toHaveTextContent(shown);
    expect(await submitAndGet(onSubmit)).toEqual({ time: value });
  });

  it('확인 없이 닫으면 값이 그대로다', async () => {
    const { onSubmit } = renderTime('19:30');
    const sheet = open();
    choose(sheet, '시', '9시');
    fireEvent.click(within(sheet).getByRole('button', { name: '닫기' }));
    expect(trigger()).toHaveTextContent('오후 7:30');
    expect(selectedOf(open(), '시')).toBe('7시');
    fireEvent.click(screen.getByRole('button', { name: '닫기' }));
    expect(await submitAndGet(onSubmit)).toEqual({ time: '19:30' });
  });

  it('위아래 화살표로 선택을 옮기고, 끝에서는 더 가지 않는다', () => {
    renderTime('19:40');
    const sheet = open();
    const minutes = dialColumn(sheet, '분');
    fireEvent.keyDown(minutes, { key: 'ArrowDown' });
    expect(selectedOf(sheet, '분')).toBe('50분');
    fireEvent.keyDown(minutes, { key: 'ArrowDown' });
    expect(selectedOf(sheet, '분')).toBe('50분');
    fireEvent.keyDown(minutes, { key: 'ArrowUp' });
    expect(selectedOf(sheet, '분')).toBe('40분');
    const halves = dialColumn(sheet, '오전과 오후');
    fireEvent.keyDown(halves, { key: 'ArrowUp' });
    fireEvent.keyDown(halves, { key: 'ArrowUp' });
    expect(selectedOf(sheet, '오전과 오후')).toBe('오전');
  });

  it('빈 값으로 저장하면 "시각을 골라 주세요"를 보여 주고 넘기지 않는다', async () => {
    const { onSubmit } = renderTime('');
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('시각을 골라 주세요');
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

describe('연습 시간', () => {
  const schema = z.object({ minutes: z.number() });

  function renderDuration(minutes: number) {
    return renderForm(schema, { minutes }, <DurationField name="minutes" label="연습 시간" />);
  }

  const trigger = () => screen.getByRole('button', { name: /^연습 시간/ });
  const open = () => openDial(trigger(), '연습 시간');

  it('시간 0 ~ 24와 분 00, 30 두 열이고, 0시간에는 30분만, 24시간에는 00분만 있다', () => {
    renderDuration(120);
    const sheet = open();
    expect(optionsOf(sheet, '시간')).toEqual(Array.from({ length: 25 }, (_, hour) => `${hour}시간`));
    expect(selectedOf(sheet, '시간')).toBe('2시간');
    expect(selectedOf(sheet, '분')).toBe('00분');
    expect(optionsOf(sheet, '분')).toEqual(['00분', '30분']);
    choose(sheet, '시간', '0시간');
    expect(optionsOf(sheet, '분')).toEqual(['30분']);
    expect(selectedOf(sheet, '분')).toBe('30분');
    choose(sheet, '시간', '24시간');
    expect(optionsOf(sheet, '분')).toEqual(['00분']);
    expect(selectedOf(sheet, '분')).toBe('00분');
  });

  it.each([
    { combo: '0시간', hour: '0시간', minute: null, value: 30, shown: '30분' },
    { combo: '1시간과 30분', hour: '1시간', minute: '30분', value: 90, shown: '1시간 30분' },
    { combo: '24시간', hour: '24시간', minute: null, value: 1440, shown: '24시간' },
  ])('조합 $combo : 확인하면 분 단위 숫자 $value : 넘긴다', async ({ hour, minute, value, shown }) => {
    const { onSubmit } = renderDuration(120);
    expect(trigger()).toHaveTextContent('2시간');
    const sheet = open();
    choose(sheet, '시간', hour);
    if (minute) choose(sheet, '분', minute);
    confirm(sheet);
    expect(trigger()).toHaveTextContent(shown);
    expect(await submitAndGet(onSubmit)).toEqual({ minutes: value });
  });
});
