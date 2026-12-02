import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { openApp, refreshOk } from '../test/openApp';
import { REGULAR, performanceServer } from '../test/performanceApi';
import { server } from '../test/server';

// 06_Performance_spec.md 화면 섹션의 "공연 상세", "상태별 화면". API: GET, PUT /api/performances/{performanceId}

async function openDetail(
  path = '/teams/7/performances/3/videos',
  options: Parameters<typeof performanceServer>[0] = {},
) {
  server.use(refreshOk);
  const api = performanceServer(options);
  const app = openApp(path);
  await screen.findByRole('heading', { level: 1, name: '2026 정기공연' });
  return { ...app, api };
}

describe('공연 상세: 상단 바와 탭', () => {
  it('뒤로, 공연 이름(제목), "영상", "곡", "명단" 탭(링크)을 보여 주고 지금 탭에 aria-current="page"를 붙인다', async () => {
    await openDetail('/teams/7/performances/3/songs');
    expect(screen.getByRole('button', { name: '뒤로' })).toBeInTheDocument();
    const tabs = screen.getByRole('navigation', { name: '공연 메뉴' });
    const links = within(tabs).getAllByRole('link');
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['영상', '/teams/7/performances/3/videos'],
      ['곡', '/teams/7/performances/3/songs'],
      ['명단', '/teams/7/performances/3/members'],
    ]);
    expect(within(tabs).getByRole('link', { name: '곡' })).toHaveAttribute('aria-current', 'page');
    expect(within(tabs).getByRole('link', { name: '영상' })).not.toHaveAttribute('aria-current');
  });

  it.each([
    ['/teams/7/performances/3/videos', 'screen-performance-videos'],
    ['/teams/7/performances/3/songs', 'screen-performance-songs'],
    ['/teams/7/performances/3/members', 'screen-performance-members'],
  ])('%s는 해당 탭의 내용 자리를 연다', async (path, testId) => {
    await openDetail(path);
    expect(screen.getByTestId(testId)).toBeInTheDocument();
  });

  it('탭을 누르면 주소가 바뀌고 공연 이름과 상단 바는 그대로다', async () => {
    const { router } = await openDetail();
    fireEvent.click(within(screen.getByRole('navigation', { name: '공연 메뉴' })).getByRole('link', { name: '명단' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/teams/7/performances/3/members'));
    expect(screen.getByRole('heading', { level: 1, name: '2026 정기공연' })).toBeInTheDocument();
  });

  it('공연 목록에서 영상 탭까지 두 번에 닿는다: 탭 없이 열면 영상 탭이다', async () => {
    const { router } = await openDetail('/teams/7/performances/3');
    expect(router.state.location.pathname).toBe('/teams/7/performances/3/videos');
  });

  it('팀장에게만 상단 바 오른쪽에 더 보기가 있다', async () => {
    await openDetail('/teams/7/performances/3/videos', { myRole: 'MEMBER' });
    expect(screen.queryByRole('button', { name: '더 보기' })).not.toBeInTheDocument();
  });
});

describe('공연 수정(팀장)', () => {
  async function openEdit() {
    const opened = await openDetail();
    fireEvent.click(await screen.findByRole('button', { name: '더 보기' }));
    const item = await screen
      .findByRole('dialog', { name: '더 보기' })
      .then((sheet) => within(sheet).getByRole('button', { name: '공연 수정' }));
    fireEvent.click(item);
    const sheet = await screen.findByRole('dialog', { name: '공연 수정' });
    return {
      ...opened,
      sheet,
      name: within(sheet).getByRole('textbox', { name: '공연 이름' }),
      description: within(sheet).getByRole('textbox', { name: '공연 설명 (선택)' }),
    };
  }

  it('더 보기의 "공연 수정"은 지금 값이 채워진 시트를 연다', async () => {
    const { name, description, sheet } = await openEdit();
    expect(name).toHaveValue('2026 정기공연');
    expect(description).toHaveValue('12월 20일 학생회관');
    expect(within(sheet).getByRole('button', { name: '저장' })).toHaveAttribute('data-variant', 'primary');
  });

  it('저장하면 시트를 닫고 토스트를 띄우며 상단 바의 이름이 바뀐다', async () => {
    const { api, name, sheet } = await openEdit();
    fireEvent.change(name, { target: { value: '정기공연 2' } });
    fireEvent.click(within(sheet).getByRole('button', { name: '저장' }));
    expect(await screen.findByText('공연을 수정했어요')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '공연 수정' })).not.toBeInTheDocument());
    expect(await screen.findByRole('heading', { level: 1, name: '정기공연 2' })).toBeInTheDocument();
    expect(api.bodies).toEqual([{ name: '정기공연 2', description: '12월 20일 학생회관' }]);
  });

  it('설명을 비우면 null로 보낸다', async () => {
    const { api, description, sheet } = await openEdit();
    fireEvent.change(description, { target: { value: '' } });
    fireEvent.click(within(sheet).getByRole('button', { name: '저장' }));
    await waitFor(() => expect(api.bodies).toEqual([{ name: '2026 정기공연', description: null }]));
  });

  it('규칙에 맞지 않으면 보내지 않고 칸 아래에 알린다', async () => {
    const { api, name, sheet } = await openEdit();
    fireEvent.change(name, { target: { value: '공연!' } });
    fireEvent.click(within(sheet).getByRole('button', { name: '저장' }));
    expect(await within(sheet).findByRole('alert')).toHaveTextContent('한글, 영문, 숫자로 100자까지 써 주세요');
    expect(api.bodies).toEqual([]);
  });

  it('서버가 INVALID_PERFORMANCE_DESCRIPTION으로 거절하면 설명 칸 아래에 알린다', async () => {
    server.use(refreshOk);
    performanceServer({
      updateResponse: () => HttpResponse.json({ code: 'INVALID_PERFORMANCE_DESCRIPTION' }, { status: 400 }),
    });
    openApp('/teams/7/performances/3/videos');
    fireEvent.click(await screen.findByRole('button', { name: '더 보기' }));
    const menu = await screen.findByRole('dialog', { name: '더 보기' });
    fireEvent.click(within(menu).getByRole('button', { name: '공연 수정' }));
    const sheet = await screen.findByRole('dialog', { name: '공연 수정' });
    fireEvent.click(within(sheet).getByRole('button', { name: '저장' }));
    expect(await within(sheet).findByRole('alert')).toHaveTextContent('100자까지 쓸 수 있어요');
  });

  it('권한이 없으면(403) "이 일을 할 권한이 없어요"를 토스트로 띄운다', async () => {
    server.use(refreshOk);
    performanceServer({ updateResponse: () => HttpResponse.json({ code: 'NOT_TEAM_LEADER' }, { status: 403 }) });
    openApp('/teams/7/performances/3/videos');
    fireEvent.click(await screen.findByRole('button', { name: '더 보기' }));
    const menu = await screen.findByRole('dialog', { name: '더 보기' });
    fireEvent.click(within(menu).getByRole('button', { name: '공연 수정' }));
    const sheet = await screen.findByRole('dialog', { name: '공연 수정' });
    fireEvent.click(within(sheet).getByRole('button', { name: '저장' }));
    expect(await screen.findByText('이 일을 할 권한이 없어요')).toBeInTheDocument();
  });
});

describe('공연 수정에서 권한이 없음(PR 35 리뷰)', () => {
  it('403을 받으면 토스트를 띄우고 시트를 닫는다(다시 저장을 눌러 같은 실패를 겪지 않게)', async () => {
    server.use(refreshOk);
    const api = performanceServer({
      updateResponse: () => HttpResponse.json({ code: 'NOT_TEAM_LEADER' }, { status: 403 }),
    });
    openApp('/teams/7/performances/3/videos');
    fireEvent.click(await screen.findByRole('button', { name: '더 보기' }));
    const menu = await screen.findByRole('dialog', { name: '더 보기' });
    fireEvent.click(within(menu).getByRole('button', { name: '공연 수정' }));
    const sheet = await screen.findByRole('dialog', { name: '공연 수정' });
    fireEvent.click(within(sheet).getByRole('button', { name: '저장' }));
    expect(await screen.findByText('이 일을 할 권한이 없어요')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '공연 수정' })).not.toBeInTheDocument());
    expect(api.calls).toEqual(['PUT /api/performances/3']);
  });
});

describe('공연 상세: 상태 화면', () => {
  it.each([
    [
      '공연이 없거나 볼 수 없음(PERFORMANCE_NOT_FOUND)',
      () => HttpResponse.json({ code: 'PERFORMANCE_NOT_FOUND' }, { status: 404 }),
    ],
    ['주소의 팀과 공연의 팀이 다름', () => HttpResponse.json({ ...REGULAR, teamId: 9 })],
  ])('%s: "찾을 수 없는 공연이에요"와 "공연 목록으로"', async (_, detailResponse) => {
    server.use(refreshOk);
    performanceServer({ detailResponse });
    openApp('/teams/7/performances/3/videos');
    expect(await screen.findByRole('heading', { name: '찾을 수 없는 공연이에요' })).toBeInTheDocument();
    const back = screen.getByRole('link', { name: '공연 목록으로' });
    expect(back).toHaveAttribute('href', '/teams/7/performances');
    expect(back).toHaveAttribute('data-variant', 'secondary');
  });

  it('처음 불러오는 동안 뼈대 화면을 보여 준다', async () => {
    server.use(refreshOk);
    performanceServer();
    server.use(http.get('/api/performances/3', async () => new Promise(() => {})));
    openApp('/teams/7/performances/3/videos');
    expect(await screen.findByRole('status', { name: /불러오는 중/ }, { timeout: 3_000 })).toBeInTheDocument();
  });

  it('불러오지 못하면 "불러오지 못했어요"와 다시 불러오기를 보여 주고, 누르면 채운다', async () => {
    server.use(refreshOk);
    performanceServer();
    let calls = 0;
    server.use(
      http.get('/api/performances/3', () => {
        calls += 1;
        return calls === 1
          ? HttpResponse.json({ code: 'INTERNAL' }, { status: 500 })
          : HttpResponse.json({ ...REGULAR, teamId: 7 });
      }),
    );
    openApp('/teams/7/performances/3/videos');
    fireEvent.click(await screen.findByRole('button', { name: '다시 불러오기' }));
    expect(await screen.findByRole('heading', { level: 1, name: '2026 정기공연' })).toBeInTheDocument();
  });
});
