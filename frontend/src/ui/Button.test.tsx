import { fireEvent, render, screen } from '@testing-library/react';
import { Pencil } from 'lucide-react';
import { describe, expect, it, vi } from 'vitest';
import { Button } from './Button';
import { IconButton } from './IconButton';

// DESIGN.md 6번 "버튼", 11번 "이름 붙이기", "의미에 맞는 요소"

describe('버튼', () => {
  it.each(['primary', 'secondary', 'text', 'danger'] as const)(
    '%s 버튼은 그 종류를 표시하고 button 요소다',
    (variant) => {
      render(<Button variant={variant}>저장</Button>);
      const button = screen.getByRole('button', { name: '저장' });
      expect(button).toHaveAttribute('data-variant', variant);
      // 폼 안에서 뜻하지 않게 제출하지 않도록 기본은 type="button"
      expect(button).toHaveAttribute('type', 'button');
    },
  );

  it('작은 보조 버튼은 크기를 표시한다', () => {
    render(
      <Button variant="secondary" size="small">
        복사
      </Button>,
    );
    expect(screen.getByRole('button', { name: '복사' })).toHaveAttribute('data-size', 'small');
  });

  it('제출 버튼으로 쓸 수 있다', () => {
    render(
      <Button variant="primary" type="submit">
        저장
      </Button>,
    );
    expect(screen.getByRole('button', { name: '저장' })).toHaveAttribute('type', 'submit');
  });

  it('누르면 onClick을 부른다', () => {
    const onClick = vi.fn();
    render(
      <Button variant="primary" onClick={onClick}>
        저장
      </Button>,
    );
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  describe('요청 중', () => {
    it('글자를 그대로 두고 스피너를 붙이며, 화면 읽기 프로그램에 처리 중임을 알린다', () => {
      render(
        <Button variant="primary" pending>
          저장
        </Button>,
      );
      const button = screen.getByRole('button', { name: '저장' });
      expect(button).toHaveAttribute('aria-busy', 'true');
      expect(button).toHaveTextContent('저장');
      expect(screen.getByTestId('spinner')).toBeInTheDocument();
    });

    it('다시 누를 수 없다(onClick을 부르지 않는다)', () => {
      const onClick = vi.fn();
      render(
        <Button variant="primary" pending onClick={onClick}>
          저장
        </Button>,
      );
      fireEvent.click(screen.getByRole('button', { name: '저장' }));
      expect(onClick).not.toHaveBeenCalled();
    });

    it('제출 버튼이면 폼을 다시 제출하지 않는다', () => {
      const onSubmit = vi.fn((event: React.FormEvent) => event.preventDefault());
      render(
        <form onSubmit={onSubmit}>
          <Button variant="primary" type="submit" pending>
            저장
          </Button>
        </form>,
      );
      fireEvent.click(screen.getByRole('button', { name: '저장' }));
      expect(onSubmit).not.toHaveBeenCalled();
    });

    it('비활성(disabled)으로 만들지 않아 포커스가 버튼에서 빠지지 않는다', () => {
      render(
        <Button variant="primary" pending>
          저장
        </Button>,
      );
      expect(screen.getByRole('button', { name: '저장' })).not.toBeDisabled();
    });
  });

  it('요청 중이 아니면 스피너가 없다', () => {
    render(<Button variant="primary">저장</Button>);
    expect(screen.queryByTestId('spinner')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '저장' })).not.toHaveAttribute('aria-busy');
  });

  it('어쩔 수 없이 비활성으로 둘 때는 disabled다', () => {
    render(
      <Button variant="secondary" disabled>
        다시 올리기
      </Button>,
    );
    expect(screen.getByRole('button', { name: '다시 올리기' })).toBeDisabled();
  });
});

describe('아이콘 버튼', () => {
  it('접근성 이름을 붙이고, 아이콘은 화면 읽기 프로그램에서 숨긴다', () => {
    render(<IconButton label="수정" icon={Pencil} />);
    const button = screen.getByRole('button', { name: '수정' });
    expect(button).toHaveAttribute('type', 'button');
    const svg = button.querySelector('svg');
    expect(svg).not.toBeNull();
    expect(svg).toHaveAttribute('aria-hidden', 'true');
  });

  it('누르면 onClick을 부른다', () => {
    const onClick = vi.fn();
    render(<IconButton label="닫기" icon={Pencil} onClick={onClick} />);
    fireEvent.click(screen.getByRole('button', { name: '닫기' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
