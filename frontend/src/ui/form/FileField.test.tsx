import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { renderForm } from '../../test/renderForm';
import { FileField, formatFileSize } from './FileField';

// DESIGN.md 6번 "파일 고르기": 받는 형식만 고를 수 있게, 고른 뒤 이름과 크기, "다른 영상 고르기", 크기나 형식이 다르면 바로 아래에 오류

const MB = 1024 * 1024;
const schema = z.object({
  file: z
    .instanceof(File)
    .nullable()
    .refine((file) => file !== null, '영상을 골라 주세요'),
});

function videoFile(name: string, bytes: number, type = 'video/mp4') {
  const file = new File(['x'], name, { type });
  Object.defineProperty(file, 'size', { value: bytes });
  return file;
}

function renderFileField() {
  return renderForm(
    schema,
    { file: null },
    <FileField
      name="file"
      label="연습 영상"
      chooseLabel="영상 고르기"
      changeLabel="다른 영상 고르기"
      accept={['.mp4', '.mov']}
      mimeTypes={['video/mp4', 'video/quicktime']}
      maxBytes={1024 * MB}
      typeError="mp4나 mov 영상만 올릴 수 있어요"
      sizeError="1GB까지 올릴 수 있어요"
    />,
  );
}

function fileInput() {
  return screen.getByLabelText('연습 영상', { selector: 'input' });
}

function choose(file: File) {
  fireEvent.change(fileInput(), { target: { files: [file] } });
}

describe('파일 고르기', () => {
  it('고르기 전에는 보조 버튼 "영상 고르기"이고, 받는 형식만 고를 수 있다', () => {
    renderFileField();
    expect(screen.getByRole('button', { name: '영상 고르기' })).toHaveAttribute('data-variant', 'secondary');
    expect(fileInput()).toHaveAttribute('accept', '.mp4,.mov,video/mp4,video/quicktime');
  });

  it('고르면 파일 이름과 크기, 글자 버튼 "다른 영상 고르기"를 보여 주고 폼에 넘긴다', async () => {
    const { onSubmit } = renderFileField();
    const file = videoFile('후렴 연습.mp4', 512 * MB);
    choose(file);
    expect(await screen.findByText('후렴 연습.mp4')).toBeInTheDocument();
    expect(screen.getByText('512MB')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '다른 영상 고르기' })).toHaveAttribute('data-variant', 'text');
    expect(screen.queryByRole('button', { name: '영상 고르기' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit.mock.calls[0]![0]).toEqual({ file });
  });

  it('형식이 다르면 고르지 않고 바로 아래에 오류를 보여 준다', async () => {
    renderFileField();
    choose(videoFile('안무.avi', 10 * MB, 'video/x-msvideo'));
    expect(await screen.findByRole('alert')).toHaveTextContent('mp4나 mov 영상만 올릴 수 있어요');
    expect(screen.queryByText('안무.avi')).not.toBeInTheDocument();
  });

  it('형식 정보가 비어 있어도 확장자로 확인한다(.MOV 대문자 포함)', async () => {
    const { onSubmit } = renderFileField();
    const file = videoFile('IMG_0001.MOV', 20 * MB, '');
    choose(file);
    expect(await screen.findByText('IMG_0001.MOV')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
  });

  it('크기 제한을 넘으면 고르지 않고 바로 아래에 오류를 보여 준다', async () => {
    renderFileField();
    choose(videoFile('긴 영상.mp4', 1024 * MB + 1));
    expect(await screen.findByRole('alert')).toHaveTextContent('1GB까지 올릴 수 있어요');
  });

  it('고르지 않고 저장하면 오류를 보여 준다', async () => {
    renderFileField();
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('영상을 골라 주세요');
  });

  it('잘못 고른 뒤 맞는 파일을 고르면 오류가 사라진다', async () => {
    renderFileField();
    choose(videoFile('안무.avi', 10 * MB, 'video/x-msvideo'));
    await screen.findByRole('alert');
    choose(videoFile('후렴.mp4', 10 * MB));
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  });
});

describe('파일 크기 표기', () => {
  it.each([
    [500 * 1024, '0.5MB'],
    [5 * MB, '5MB'],
    [512 * MB, '512MB'],
    [1023.4 * MB, '1023MB'],
    [1024 * MB, '1GB'],
    [1.5 * 1024 * MB, '1.5GB'],
  ])('%d바이트 → %s', (bytes, text) => {
    expect(formatFileSize(bytes)).toBe(text);
  });
});
