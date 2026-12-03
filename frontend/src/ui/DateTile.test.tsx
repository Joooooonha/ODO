import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DateTile } from './DateTile';

// DESIGN.md 6번 "날짜 타일". 시간대는 기기와 상관없이 한국 시간이다(테스트는 기기 시간대를 미국 서부로 두고 돈다)

describe('날짜 타일', () => {
  it('월, 일, 요일을 위에서부터 보여 준다', () => {
    render(<DateTile value="2026-11-28T10:00:00Z" />);
    const tile = screen.getByTestId('date-tile');
    expect(tile.querySelector('[data-part="month"]')).toHaveTextContent('11월');
    expect(tile.querySelector('[data-part="day"]')).toHaveTextContent('28');
    expect(tile.querySelector('[data-part="weekday"]')).toHaveTextContent('토');
  });

  it('화면 읽기 프로그램에는 "11월 28일 토요일"로 한 번에 읽어 주고, 눈에 보이는 조각은 숨긴다', () => {
    render(<DateTile value="2026-11-28T10:00:00Z" />);
    const tile = screen.getByTestId('date-tile');
    expect(screen.getByText('11월 28일 토요일')).toHaveClass('sr-only');
    expect(tile.querySelector('[data-part="month"]')).toHaveAttribute('aria-hidden', 'true');
    expect(tile.querySelector('[data-part="day"]')).toHaveAttribute('aria-hidden', 'true');
    expect(tile.querySelector('[data-part="weekday"]')).toHaveAttribute('aria-hidden', 'true');
  });

  it('한국 시간으로 날짜를 센다(UTC로는 28일이어도 한국에서는 29일 새벽이면 29일 일요일)', () => {
    render(<DateTile value="2026-11-28T16:00:00Z" />);
    const tile = screen.getByTestId('date-tile');
    expect(tile.querySelector('[data-part="day"]')).toHaveTextContent('29');
    expect(tile.querySelector('[data-part="weekday"]')).toHaveTextContent('일');
    expect(screen.getByText('11월 29일 일요일')).toBeInTheDocument();
  });
});

describe('날짜 타일의 작은 크기(목록 행 안)', () => {
  it('size="small"이면 data-size="small"이고, 월, 일, 요일은 그대로다', () => {
    render(<DateTile value="2026-11-28T10:00:00Z" size="small" />);
    const tile = screen.getByTestId('date-tile');
    expect(tile).toHaveAttribute('data-size', 'small');
    expect(tile.querySelector('[data-part="day"]')).toHaveTextContent('28');
    expect(screen.getByText('11월 28일 토요일')).toBeInTheDocument();
  });

  it('크기를 정하지 않으면 큰 크기다', () => {
    render(<DateTile value="2026-11-28T10:00:00Z" />);
    expect(screen.getByTestId('date-tile')).not.toHaveAttribute('data-size', 'small');
  });
});
