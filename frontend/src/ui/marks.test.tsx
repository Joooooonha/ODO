import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Avatar } from './Avatar';
import { CountBadge, NewDot } from './Badge';
import { StatusChip } from './StatusChip';

// DESIGN.md 6번 "배지와 점", "아바타", 11번 "색만으로 알리지 않기"

describe('상태 칩', () => {
  it.each(['neutral', 'success', 'warning', 'danger'] as const)('%s 짝을 표시하고 글자로 상태를 쓴다', (tone) => {
    render(<StatusChip tone={tone}>참여 확정</StatusChip>);
    const chip = screen.getByText('참여 확정');
    expect(chip).toHaveAttribute('data-tone', tone);
  });

  it('짝을 정하지 않으면 중립이다', () => {
    render(<StatusChip>팀장</StatusChip>);
    expect(screen.getByText('팀장')).toHaveAttribute('data-tone', 'neutral');
  });
});

describe('새 알림 점', () => {
  it('화면 읽기 프로그램에 "새 알림 있음"을 읽어 준다', () => {
    render(<NewDot />);
    expect(screen.getByText('새 알림 있음')).toBeInTheDocument();
    expect(screen.getByTestId('new-dot')).toBeInTheDocument();
  });
});

describe('숫자 배지', () => {
  it.each([
    [1, '1'],
    [99, '99'],
    [100, '99+'],
    [1234, '99+'],
  ])('%i → %s', (count, text) => {
    render(<CountBadge count={count} />);
    expect(screen.getByTestId('count-badge')).toHaveTextContent(text);
  });

  it('0이면 그리지 않는다', () => {
    render(<CountBadge count={0} />);
    expect(screen.queryByTestId('count-badge')).not.toBeInTheDocument();
  });
});

describe('아바타', () => {
  it('사진이 없으면 이름의 첫 글자를 보여 준다', () => {
    render(<Avatar name="김서연" />);
    expect(screen.getByTestId('avatar')).toHaveTextContent('김');
  });

  it('이름이 영어여도 첫 글자를 대문자로 보여 준다', () => {
    render(<Avatar name="jun" />);
    expect(screen.getByTestId('avatar')).toHaveTextContent('J');
  });

  it('사진이 있으면 사진을 보여 준다', () => {
    render(<Avatar name="김서연" src="https://example.com/a.jpg" />);
    expect(screen.getByTestId('avatar').querySelector('img')).toHaveAttribute('src', 'https://example.com/a.jpg');
  });

  it('이름은 옆 글자가 읽히므로 화면 읽기 프로그램에서 숨긴다', () => {
    render(<Avatar name="김서연" />);
    expect(screen.getByTestId('avatar')).toHaveAttribute('aria-hidden', 'true');
  });

  it.each([
    ['list', 32],
    ['comment', 28],
  ] as const)('%s 크기는 %ipx다', (size, px) => {
    render(<Avatar name="김서연" size={size} />);
    expect(screen.getByTestId('avatar')).toHaveAttribute('data-size', String(px));
  });
});
