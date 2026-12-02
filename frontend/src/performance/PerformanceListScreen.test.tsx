import { fireEvent, screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { openApp, refreshOk } from '../test/openApp';
import { REGULAR, SHOWCASE, performanceServer } from '../test/performanceApi';
import { server } from '../test/server';

// 06_Performance_spec.md 화면 섹션의 "공연 목록", "상태별 화면"

async function openList(options: Parameters<typeof performanceServer>[0] = {}) {
  server.use(refreshOk);
  const api = performanceServer(options);
  const app = openApp('/teams/7/performances');
  await screen.findByRole('heading', { level: 1, name: '공연' });
  return { ...app, api };
}

describe('공연 목록', () => {
  it('큰 제목 "공연"과 공연마다 묶음 하나(API 순서)를 보여 준다', async () => {
    await openList();
    expect(screen.getByTestId('screen-performances')).toBeInTheDocument();
    const links = await screen.findAllByRole('link', { name: /정기공연|쇼케이스/ });
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/teams/7/performances/3/videos',
      '/teams/7/performances/4/videos',
    ]);
  });

  it('공연 이름 타일(첫 글자), 이름, 설명, 내 역할 칩, 꺾쇠를 보여 주고, 묶음 전체가 링크다', async () => {
    await openList();
    const link = await screen.findByRole('link', { name: /2026 정기공연/ });
    const tile = within(link).getByTestId('performance-tile');
    expect(tile).toHaveTextContent('2');
    expect(tile).toHaveAttribute('aria-hidden', 'true');
    expect(within(link).getByText('2026 정기공연')).toBeInTheDocument();
    expect(within(link).getByText('12월 20일 학생회관')).toBeInTheDocument();
    expect(within(link).getByText('디렉터')).toHaveAttribute('data-tone', 'neutral');
    expect(within(link).getByTestId('row-chevron')).toBeInTheDocument();
  });

  it('설명이 없으면 "설명 없음", 팀원이면 "팀원" 칩', async () => {
    await openList();
    const link = await screen.findByRole('link', { name: /쇼케이스/ });
    expect(within(link).getByText('설명 없음')).toBeInTheDocument();
    expect(within(link).getByText('팀원')).toBeInTheDocument();
  });

  it('묶음은 흰 묶음이다(항목마다 묶음)', async () => {
    await openList();
    const link = await screen.findByRole('link', { name: /2026 정기공연/ });
    expect(link.closest('[data-tone]')).toHaveAttribute('data-tone', 'white');
  });

  it('팀장에게는 아래 고정 주요 버튼 "공연 만들기"가 있다', async () => {
    await openList({ myRole: 'LEADER' });
    const create = await screen.findByRole('link', { name: '공연 만들기' });
    expect(create).toHaveAttribute('href', '/teams/7/performances/new');
    expect(create).toHaveAttribute('data-variant', 'primary');
  });

  it('팀원에게는 "공연 만들기"가 없다', async () => {
    await openList({ myRole: 'MEMBER' });
    await screen.findByRole('link', { name: /2026 정기공연/ });
    expect(screen.queryByRole('link', { name: '공연 만들기' })).not.toBeInTheDocument();
  });
});

describe('공연이 없을 때', () => {
  it('팀장: "첫 공연을 만들어 보세요"와 "공연 만들기"', async () => {
    await openList({ performances: [], myRole: 'LEADER' });
    expect(await screen.findByText('첫 공연을 만들어 보세요')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '공연 만들기' })).toHaveAttribute('href', '/teams/7/performances/new');
  });

  it('팀원: "공연 명단에 들어가면 여기에 보여요"만, 버튼 없음', async () => {
    await openList({ performances: [], myRole: 'MEMBER' });
    expect(await screen.findByText('공연 명단에 들어가면 여기에 보여요')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '공연 만들기' })).not.toBeInTheDocument();
    // 화면 위쪽의 팀 바꾸기 버튼은 빼고, 이 화면의 내용 자리에 행동 버튼이 없는지 본다
    expect(within(screen.getByTestId('screen-performances')).queryByRole('button')).not.toBeInTheDocument();
  });
});

describe('상태 화면', () => {
  it('처음 불러오는 동안 뼈대 화면(흰 묶음 자리)을 보여 준다', async () => {
    server.use(refreshOk);
    performanceServer();
    server.use(http.get('/api/teams/7/performances', async () => new Promise(() => {})));
    openApp('/teams/7/performances');
    expect(await screen.findByRole('status', { name: /불러오는 중/ }, { timeout: 3_000 })).toBeInTheDocument();
    expect(screen.getByTestId('screen-performances')).toBeInTheDocument();
  });

  it('불러오지 못하면 "불러오지 못했어요"와 다시 불러오기를 보여 주고, 누르면 채운다', async () => {
    server.use(refreshOk);
    performanceServer();
    let calls = 0;
    server.use(
      http.get('/api/teams/7/performances', () => {
        calls += 1;
        return calls === 1
          ? HttpResponse.json({ code: 'INTERNAL' }, { status: 500 })
          : HttpResponse.json([REGULAR, SHOWCASE]);
      }),
    );
    openApp('/teams/7/performances');
    fireEvent.click(await screen.findByRole('button', { name: '다시 불러오기' }));
    expect(await screen.findByRole('link', { name: /2026 정기공연/ })).toBeInTheDocument();
  });
});
