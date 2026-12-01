import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { renderForm } from '../../test/renderForm';
import { TextArea } from './TextArea';
import { TextField } from './TextField';

// DESIGN.md 6번 "입력칸", "여러 줄 입력칸", "날짜와 시각 입력"의 숫자 칸, 11번 "바뀌는 내용"

const titleSchema = z.object({ title: z.string().min(1, '제목을 입력해 주세요').max(10, '10자까지 쓸 수 있어요') });

describe('입력칸', () => {
  it('라벨이 칸의 이름이고, 안내 문구는 실제 예시다(라벨을 대신하지 않는다)', () => {
    renderForm(titleSchema, { title: '' }, <TextField name="title" label="제목" placeholder="후렴 동작 정리" />);
    const input = screen.getByRole('textbox', { name: '제목' });
    expect(input).toHaveAttribute('placeholder', '후렴 동작 정리');
    expect(screen.getByText('제목')).toBeVisible();
  });

  it('기본값을 보여 주고, 입력한 값을 폼에 넘긴다', async () => {
    const { onSubmit } = renderForm(titleSchema, { title: '정기 연습' }, <TextField name="title" label="제목" />);
    expect(screen.getByLabelText('제목')).toHaveValue('정기 연습');
    fireEvent.change(screen.getByLabelText('제목'), { target: { value: '번개 연습' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit.mock.calls[0]![0]).toEqual({ title: '번개 연습' });
  });

  describe('글자 수', () => {
    it('제한이 있으면 "지금/제한"을 보여 주고, 입력하면 바뀐다', () => {
      renderForm(titleSchema, { title: '후렴' }, <TextField name="title" label="제목" maxLength={10} />);
      expect(screen.getByTestId('char-count')).toHaveTextContent('2/10');
      fireEvent.change(screen.getByLabelText('제목'), { target: { value: '후렴 연습' } });
      expect(screen.getByTestId('char-count')).toHaveTextContent('5/10');
    });

    it('제한에 닿으면 표시가 바뀐다', () => {
      renderForm(titleSchema, { title: '' }, <TextField name="title" label="제목" maxLength={10} />);
      fireEvent.change(screen.getByLabelText('제목'), { target: { value: '가나다라마바사아자차' } });
      expect(screen.getByTestId('char-count')).toHaveTextContent('10/10');
      expect(screen.getByTestId('char-count')).toHaveAttribute('data-limit', 'true');
    });

    it('제한보다 길게 쓸 수 없다(붙여넣기 포함)', () => {
      renderForm(titleSchema, { title: '' }, <TextField name="title" label="제목" maxLength={10} />);
      expect(screen.getByLabelText('제목')).toHaveAttribute('maxlength', '10');
    });

    it('제한이 없으면 글자 수를 보여 주지 않는다', () => {
      renderForm(titleSchema, { title: '' }, <TextField name="title" label="제목" />);
      expect(screen.queryByTestId('char-count')).not.toBeInTheDocument();
    });
  });

  describe('오류', () => {
    it('칸 바로 아래에 문구를 보여 주고, 칸을 잘못된 값으로 표시하며 문구와 잇는다', async () => {
      renderForm(titleSchema, { title: '' }, <TextField name="title" label="제목" />);
      fireEvent.click(screen.getByRole('button', { name: '저장' }));
      const input = screen.getByLabelText('제목');
      await waitFor(() => expect(input).toHaveAttribute('aria-invalid', 'true'));
      expect(input).toHaveAccessibleDescription('제목을 입력해 주세요');
    });

    it('오류 문구는 화면 읽기 프로그램이 바로 읽는다', async () => {
      renderForm(titleSchema, { title: '' }, <TextField name="title" label="제목" />);
      fireEvent.click(screen.getByRole('button', { name: '저장' }));
      expect(await screen.findByRole('alert')).toHaveTextContent('제목을 입력해 주세요');
    });

    it('오류가 없으면 잘못된 값 표시가 없다', () => {
      renderForm(titleSchema, { title: '' }, <TextField name="title" label="제목" />);
      expect(screen.getByLabelText('제목')).not.toHaveAttribute('aria-invalid', 'true');
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });

  it('입력 종류에 맞는 키보드를 띄우는 속성을 넘긴다', () => {
    renderForm(
      z.object({ link: z.string() }),
      { link: '' },
      <TextField name="link" label="링크" type="url" inputMode="url" autoComplete="url" />,
    );
    const input = screen.getByLabelText('링크');
    expect(input).toHaveAttribute('type', 'url');
    expect(input).toHaveAttribute('inputmode', 'url');
    expect(input).toHaveAttribute('autocomplete', 'url');
  });

  it('숫자 칸은 숫자 키보드를 띄우고, 단위를 칸 안에 붙인다', () => {
    renderForm(
      z.object({ capacity: z.string() }),
      { capacity: '' },
      <TextField name="capacity" label="정원" inputMode="numeric" unit="명" />,
    );
    const input = screen.getByLabelText('정원');
    expect(input).toHaveAttribute('inputmode', 'numeric');
    expect(screen.getByTestId('field-unit')).toHaveTextContent('명');
    // 단위도 칸의 설명으로 읽힌다
    expect(input).toHaveAccessibleDescription('명');
  });
});

describe('여러 줄 입력칸', () => {
  const memoSchema = z.object({ memo: z.string().max(300) });

  it('라벨이 이름인 여러 줄 칸이고, 처음 높이는 3줄이다', () => {
    renderForm(memoSchema, { memo: '' }, <TextArea name="memo" label="메모" placeholder="준비물이나 공지" />);
    const textarea = screen.getByRole('textbox', { name: '메모' });
    expect(textarea.tagName).toBe('TEXTAREA');
    expect(textarea).toHaveAttribute('rows', '3');
  });

  it('글자 수를 보여 준다', () => {
    renderForm(memoSchema, { memo: '물' }, <TextArea name="memo" label="메모" maxLength={300} />);
    expect(screen.getByTestId('char-count')).toHaveTextContent('1/300');
  });
});
