import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { CalendarDays } from 'lucide-react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithRouter } from '../test/renderWithRouter';
import { GroupHeader } from './GroupHeader';
import { InfoRow } from './InfoRow';
import { ListRow } from './ListRow';
import { Section } from './Section';

// DESIGN.md 6번 "목록 행", "정보 행", "화면 바탕과 묶음 영역", 11번 "의미에 맞는 요소"

describe('목록 행', () => {
  it('다른 화면으로 가는 행은 링크이고, 오른쪽 끝에 꺾쇠를 둔다', async () => {
    const { router } = await renderWithRouter(
      <ListRow title="후렴 연습" description="24기 김서연 · 어제" href="/teams/7/videos/12" />,
    );
    const link = await screen.findByRole('link', { name: /후렴 연습/ });
    expect(link).toHaveAttribute('href', '/teams/7/videos/12');
    expect(screen.getByTestId('row-chevron')).toBeInTheDocument();

    fireEvent.click(link);
    await waitFor(() => expect(router.state.location.pathname).toBe('/teams/7/videos/12'));
  });

  it('행동만 하는 행은 버튼이고 꺾쇠가 없다', () => {
    const onClick = vi.fn();
    render(<ListRow title="블랙홀" onClick={onClick} />);
    fireEvent.click(screen.getByRole('button', { name: /블랙홀/ }));
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('row-chevron')).not.toBeInTheDocument();
  });

  it('누를 수 없는 행은 링크도 버튼도 아니다', () => {
    render(<ListRow title="24기 김서연" />);
    expect(screen.getByText('24기 김서연')).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('제목, 보조 정보, 오른쪽 내용을 보여 준다', () => {
    render(<ListRow title="후렴 연습" description="24기 김서연 · 어제" trailing={<span>3:12</span>} />);
    expect(screen.getByText('후렴 연습')).toBeInTheDocument();
    expect(screen.getByText('24기 김서연 · 어제')).toBeInTheDocument();
    expect(screen.getByText('3:12')).toBeInTheDocument();
  });

  it('보지 않은 항목은 점을 두고, 화면 읽기 프로그램에 "보지 않음"을 읽어 준다', async () => {
    await renderWithRouter(<ListRow title="새 영상" href="/teams/7/videos/12" unread />);
    const link = await screen.findByRole('link');
    expect(link).toHaveAccessibleName(/보지 않음/);
    expect(screen.getByTestId('unread-dot')).toHaveAttribute('aria-hidden', 'true');
  });

  it('본 항목에는 점도 "보지 않음"도 없다', async () => {
    await renderWithRouter(<ListRow title="새 영상" href="/teams/7/videos/12" />);
    const link = await screen.findByRole('link');
    expect(link).not.toHaveAccessibleName(/보지 않음/);
    expect(screen.queryByTestId('unread-dot')).not.toBeInTheDocument();
  });

  it('종류 아이콘 원은 화면 읽기 프로그램에서 숨긴다', () => {
    render(<ListRow title="정기 연습" kindIcon={CalendarDays} />);
    expect(screen.getByTestId('kind-icon')).toHaveAttribute('aria-hidden', 'true');
  });

  describe('하나씩 지울 수 있는 행', () => {
    it('오른쪽 끝에 무엇을 지우는지 이름을 붙인 닫기 버튼을 두고, 누르면 확인 없이 onRemove를 부른다', async () => {
      const onRemove = vi.fn();
      await renderWithRouter(
        <ListRow
          title="새 영상이 올라왔어요"
          href="/teams/7/videos/12"
          onRemove={onRemove}
          removeLabel="알림 지우기"
        />,
      );
      fireEvent.click(await screen.findByRole('button', { name: '알림 지우기' }));
      expect(onRemove).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    });

    it('닫기 버튼은 행의 링크 안에 들어가지 않는다(링크 안에 버튼을 넣지 않는다)', async () => {
      await renderWithRouter(
        <ListRow
          title="새 영상이 올라왔어요"
          href="/teams/7/videos/12"
          onRemove={() => {}}
          removeLabel="알림 지우기"
        />,
      );
      const link = await screen.findByRole('link');
      expect(within(link).queryByRole('button')).not.toBeInTheDocument();
    });
  });
});

describe('묶음 머리글', () => {
  it('제목으로 보여 준다', () => {
    render(<GroupHeader>오늘</GroupHeader>);
    expect(screen.getByRole('heading', { name: '오늘' })).toBeInTheDocument();
  });

  it('제목 단계를 정할 수 있다(기본은 h2)', () => {
    render(
      <>
        <GroupHeader>오늘</GroupHeader>
        <GroupHeader level={3}>필수 2</GroupHeader>
      </>,
    );
    expect(screen.getByRole('heading', { name: '오늘', level: 2 })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '필수 2', level: 3 })).toBeInTheDocument();
  });
});

describe('정보 행', () => {
  it('라벨과 값을 짝으로 보여 준다', () => {
    render(<InfoRow label="장소" value="강남 연습실 A홀" />);
    const term = screen.getByRole('term');
    expect(term).toHaveTextContent('장소');
    expect(screen.getByRole('definition')).toHaveTextContent('강남 연습실 A홀');
  });

  it('보조 행동은 행 오른쪽의 버튼이다', () => {
    const onCopy = vi.fn();
    render(<InfoRow label="비밀번호" value="1234" action={{ label: '복사', onClick: onCopy }} />);
    const button = screen.getByRole('button', { name: '복사' });
    expect(button).toHaveAttribute('data-size', 'small');
    fireEvent.click(button);
    expect(onCopy).toHaveBeenCalledTimes(1);
  });
});

describe('묶음', () => {
  it('제목이 있는 흰 묶음은 그 제목을 이름으로 하는 영역이다', () => {
    render(
      <Section title="입장 요청" count={2}>
        <p>내용</p>
      </Section>,
    );
    const region = screen.getByRole('region', { name: /입장 요청/ });
    expect(within(region).getByRole('heading', { name: /입장 요청/ })).toBeInTheDocument();
    expect(within(region).getByText('2')).toBeInTheDocument();
    expect(region).toHaveAttribute('data-tone', 'white');
  });

  it('흰 바탕 화면에서 쓰는 회색 묶음을 고를 수 있다', () => {
    render(
      <Section tone="gray" label="영상 정보">
        <p>내용</p>
      </Section>,
    );
    expect(screen.getByRole('region', { name: '영상 정보' })).toHaveAttribute('data-tone', 'gray');
  });
});
