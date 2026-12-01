import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { renderForm } from '../../test/renderForm';
import { CheckboxField } from './CheckboxField';
import { ChoiceButtons } from './ChoiceButtons';
import { ToggleField } from './ToggleField';

// DESIGN.md 6번 "선택 버튼", "체크박스와 토글", 11번 "색만으로 알리지 않기"

async function submitAndGet(onSubmit: ReturnType<typeof renderForm>['onSubmit']) {
  fireEvent.click(screen.getByRole('button', { name: '저장' }));
  await waitFor(() => expect(onSubmit).toHaveBeenCalled());
  return onSubmit.mock.calls[0]![0] as Record<string, unknown>;
}

describe('선택 버튼', () => {
  const schema = z.object({ vote: z.enum(['ATTEND', 'ABSENT'], { message: '참여나 불참을 골라 주세요' }).nullable() });
  const options = [
    { value: 'ATTEND', label: '참여' },
    { value: 'ABSENT', label: '불참' },
  ] as const;

  it('라벨이 이름인 radiogroup이고, 항목은 radio다', () => {
    renderForm(schema, { vote: null }, <ChoiceButtons name="vote" label="참여 투표" options={options} />);
    const group = screen.getByRole('radiogroup', { name: '참여 투표' });
    expect(
      within(group)
        .getAllByRole('radio')
        .map((radio) => radio.textContent),
    ).toEqual(['참여', '불참']);
  });

  it('고른 것에 aria-checked와 체크 아이콘을 붙인다(색만으로 알리지 않는다)', () => {
    renderForm(schema, { vote: 'ABSENT' }, <ChoiceButtons name="vote" label="참여 투표" options={options} />);
    const absent = screen.getByRole('radio', { name: '불참' });
    expect(absent).toHaveAttribute('aria-checked', 'true');
    expect(within(absent).getByTestId('choice-check')).toBeInTheDocument();
    const attend = screen.getByRole('radio', { name: '참여' });
    expect(attend).toHaveAttribute('aria-checked', 'false');
    expect(within(attend).queryByTestId('choice-check')).not.toBeInTheDocument();
  });

  it('누르면 그 값을 고르고 폼에 넘긴다', async () => {
    const { onSubmit } = renderForm(
      schema,
      { vote: null },
      <ChoiceButtons name="vote" label="참여 투표" options={options} />,
    );
    fireEvent.click(screen.getByRole('radio', { name: '참여' }));
    expect(screen.getByRole('radio', { name: '참여' })).toHaveAttribute('aria-checked', 'true');
    expect(await submitAndGet(onSubmit)).toEqual({ vote: 'ATTEND' });
  });

  it('오류는 묶음 아래에 보여 준다', async () => {
    const required = z.object({
      vote: z
        .enum(['ATTEND', 'ABSENT'])
        .nullable()
        .refine((value) => value !== null, '참여나 불참을 골라 주세요'),
    });
    renderForm(required, { vote: null }, <ChoiceButtons name="vote" label="참여 투표" options={options} />);
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('참여나 불참을 골라 주세요');
    expect(screen.getByRole('radiogroup', { name: '참여 투표' })).toHaveAccessibleDescription(
      '참여나 불참을 골라 주세요',
    );
  });
});

describe('체크박스', () => {
  const schema = z.object({ agree: z.boolean() });

  it('라벨이 이름인 checkbox이고, 라벨을 눌러도 바뀐다', async () => {
    const { onSubmit } = renderForm(schema, { agree: false }, <CheckboxField name="agree" label="명단에 넣기" />);
    const checkbox = screen.getByRole('checkbox', { name: '명단에 넣기' });
    expect(checkbox).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(screen.getByText('명단에 넣기'));
    expect(checkbox).toHaveAttribute('aria-checked', 'true');
    expect(await submitAndGet(onSubmit)).toEqual({ agree: true });
  });
});

describe('토글', () => {
  const schema = z.object({ voting: z.boolean() });

  it('라벨이 이름인 switch이고 aria-checked로 켜짐을 알린다', () => {
    renderForm(schema, { voting: true }, <ToggleField name="voting" label="참여 투표 받기" />);
    expect(screen.getByRole('switch', { name: '참여 투표 받기' })).toHaveAttribute('aria-checked', 'true');
  });

  it('토글이나 라벨을 누르면 바뀌고 폼에 넘긴다', async () => {
    const { onSubmit } = renderForm(schema, { voting: false }, <ToggleField name="voting" label="참여 투표 받기" />);
    const toggle = screen.getByRole('switch', { name: '참여 투표 받기' });
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(screen.getByText('참여 투표 받기'));
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(toggle);
    expect(await submitAndGet(onSubmit)).toEqual({ voting: true });
  });

  it('설명 문구를 토글의 설명으로 잇는다', () => {
    renderForm(
      schema,
      { voting: false },
      <ToggleField name="voting" label="참여 투표 받기" description="만든 뒤에는 바꿀 수 없어요" />,
    );
    expect(screen.getByRole('switch', { name: '참여 투표 받기' })).toHaveAccessibleDescription(
      '만든 뒤에는 바꿀 수 없어요',
    );
  });
});
