import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { openApp, refreshOk } from '../test/openApp';
import { ROSTER, performanceServer } from '../test/performanceApi';
import { server } from '../test/server';

// 06_Performance_spec.md 화면 섹션의 "명단 탭", "상태별 화면". API: 명단, 디렉터 지정

async function openMembers(options: Parameters<typeof performanceServer>[0] = {}) {
  server.use(refreshOk);
  const api = performanceServer(options);
  const app = openApp('/teams/7/performances/3/members');
  await screen.findByRole('heading', { level: 1, name: '2026 정기공연' });
  await screen.findByRole('region', { name: /^디렉터 2/ });
  return { ...app, api };
}

const textsIn = (region: HTMLElement) =>
  within(region)
    .getAllByText(/기 /)
    .map((node) => node.textContent);

describe('명단 탭: 목록', () => {
  it('"디렉터 N"과 "팀원 N" 묶음을 차례로 두고, API 순서 그대로 "기수 이름"을 보여 준다', async () => {
    await openMembers();
    expect(screen.getByTestId('screen-performance-members')).toBeInTheDocument();
    const directors = screen.getByRole('region', { name: /^디렉터 2/ });
    const members = screen.getByRole('region', { name: /^팀원 1/ });
    expect(textsIn(directors)).toEqual(['24기 박준하', '23기 김서연']);
    expect(textsIn(members)).toEqual(['25기 정하늘']);
    expect(within(directors).getAllByTestId('avatar')).toHaveLength(2);
    expect(directors).toHaveAttribute('data-tone', 'white');
  });

  it('팀장에게만 "팀장" 칩을 붙인다(팀원 목록의 역할로 안다)', async () => {
    await openMembers();
    const directors = screen.getByRole('region', { name: /^디렉터 2/ });
    await waitFor(() => expect(within(directors).getAllByText('팀장')).toHaveLength(1));
    expect(within(directors).getByText('팀장').closest('[class*="_row_"]')?.textContent).toContain('박준하');
    expect(within(screen.getByRole('region', { name: /^팀원 1/ })).queryByText('팀장')).not.toBeInTheDocument();
  });

  it('팀원이 없으면 "팀원" 묶음을 두지 않는다', async () => {
    server.use(refreshOk);
    performanceServer({ roster: ROSTER.slice(0, 2).map((member) => ({ ...member })) });
    openApp('/teams/7/performances/3/members');
    await screen.findByRole('region', { name: /^디렉터 2/ });
    expect(screen.queryByRole('region', { name: /^팀원/ })).not.toBeInTheDocument();
  });
});

describe('명단 탭: 팀장의 도구', () => {
  it('팀원 행에 글자 버튼 "디렉터로 지정"이 있고, 디렉터 행에는 없다', async () => {
    await openMembers({ myRole: 'LEADER' });
    const members = screen.getByRole('region', { name: /^팀원 1/ });
    expect(within(members).getByRole('button', { name: '정하늘 디렉터로 지정' })).toHaveAttribute(
      'data-variant',
      'text',
    );
    expect(within(screen.getByRole('region', { name: /^디렉터 2/ })).queryByRole('button')).not.toBeInTheDocument();
  });

  it('아래 고정 주요 버튼 "명단에 추가"는 명단 추가 화면으로 간다', async () => {
    await openMembers({ myRole: 'LEADER' });
    const add = screen.getByRole('link', { name: '명단에 추가' });
    expect(add).toHaveAttribute('href', '/teams/7/performances/3/members/add');
    expect(add).toHaveAttribute('data-variant', 'primary');
  });

  it('팀장이 아니면 "디렉터로 지정"도 "명단에 추가"도 없다', async () => {
    await openMembers({ myRole: 'MEMBER' });
    expect(screen.queryByRole('button', { name: /디렉터로 지정/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '명단에 추가' })).not.toBeInTheDocument();
  });
});

describe('디렉터로 지정', () => {
  async function openConfirm() {
    const opened = await openMembers({ myRole: 'LEADER' });
    fireEvent.click(screen.getByRole('button', { name: '정하늘 디렉터로 지정' }));
    const dialog = await screen.findByRole('alertdialog', { name: '정하늘님을 디렉터로 지정할까요?' });
    return { ...opened, dialog };
  }

  it('확인 대화상자를 거친다: 설명, "취소"와 "지정"', async () => {
    const { dialog } = await openConfirm();
    expect(dialog).toHaveAccessibleDescription(
      '디렉터는 곡을 만들고 연습 영상을 올릴 수 있어요. 1차에는 지정을 해제할 수 없어요',
    );
    expect(within(dialog).getByRole('button', { name: '취소' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: '지정' })).toBeInTheDocument();
  });

  it('"취소"하면 아무것도 보내지 않는다', async () => {
    const { api, dialog } = await openConfirm();
    fireEvent.click(within(dialog).getByRole('button', { name: '취소' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(api.calls).toEqual([]);
  });

  it('"지정"하면 그 행이 디렉터 묶음으로 옮겨 가고, 개수가 바뀌며, 토스트를 띄운다', async () => {
    const { api, dialog } = await openConfirm();
    fireEvent.click(within(dialog).getByRole('button', { name: '지정' }));
    expect(await screen.findByText('디렉터로 지정했어요')).toBeInTheDocument();
    const directors = await screen.findByRole('region', { name: /^디렉터 3/ });
    expect(textsIn(directors)).toEqual(['24기 박준하', '23기 김서연', '25기 정하늘']);
    await waitFor(() => expect(screen.queryByRole('region', { name: /^팀원/ })).not.toBeInTheDocument());
    expect(api.calls).toEqual(['PATCH /api/performances/3/members/60']);
    expect(api.bodies).toEqual([{ role: 'DIRECTOR' }]);
  });

  it('그 사람이 명단에 없다는 응답(404)이면 알리고 명단을 다시 불러온다', async () => {
    server.use(refreshOk);
    const api = performanceServer({
      myRole: 'LEADER',
      designateResponse: () => HttpResponse.json({ code: 'PERFORMANCE_MEMBER_NOT_FOUND' }, { status: 404 }),
    });
    openApp('/teams/7/performances/3/members');
    fireEvent.click(await screen.findByRole('button', { name: '정하늘 디렉터로 지정' }));
    api.roster = api.roster.filter((member) => member.accountId !== 60);
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: '지정' }));
    expect(await screen.findByText('명단이 바뀌었어요')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('25기 정하늘')).not.toBeInTheDocument());
  });

  it('권한이 없다는 응답(403)이면 토스트를 띄운다', async () => {
    server.use(refreshOk);
    performanceServer({
      myRole: 'LEADER',
      designateResponse: () => HttpResponse.json({ code: 'NOT_TEAM_LEADER' }, { status: 403 }),
    });
    openApp('/teams/7/performances/3/members');
    fireEvent.click(await screen.findByRole('button', { name: '정하늘 디렉터로 지정' }));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: '지정' }));
    expect(await screen.findByText('이 일을 할 권한이 없어요')).toBeInTheDocument();
  });
});

describe('명단 탭: 상태 화면', () => {
  it('불러오지 못하면 "불러오지 못했어요"와 다시 불러오기를 보여 주고, 누르면 채운다', async () => {
    server.use(refreshOk);
    const api = performanceServer();
    // 포커스 변화로 새로 읽어도 결과가 같도록, 호출 횟수가 아니라 "다시 불러오기"를 누른 뒤부터 성공하게 한다
    let failing = true;
    server.use(
      http.get('/api/performances/3/members', () =>
        failing ? HttpResponse.json({ code: 'INTERNAL' }, { status: 500 }) : HttpResponse.json(api.roster),
      ),
    );
    openApp('/teams/7/performances/3/members');
    const retry = await screen.findByRole('button', { name: '다시 불러오기' });
    failing = false;
    fireEvent.click(retry);
    expect(await screen.findByRole('region', { name: /^디렉터 2/ })).toBeInTheDocument();
  });

  it('처음 불러오는 동안 뼈대 화면을 보여 준다', async () => {
    server.use(refreshOk);
    performanceServer();
    server.use(http.get('/api/performances/3/members', async () => new Promise(() => {})));
    openApp('/teams/7/performances/3/members');
    expect(await screen.findByRole('status', { name: /불러오는 중/ }, { timeout: 3_000 })).toBeInTheDocument();
  });
});
