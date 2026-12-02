import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { getAccessToken } from '../auth/session';
import { openApp, refreshOk, teamsOk } from '../test/openApp';
import { server } from '../test/server';
import { teamTabServer } from '../test/teamTabApi';

// 12_Account_spec.md 화면 섹션의 "내 정보". 02_TeamSpace_spec.md의 팀 탭, 팀이 없을 때의 "내 정보" 묶음

/** 이름을 바꾸면 이후 조회에도 바뀐 이름을 주는 서버 */
function meServer(patchResponse?: () => Response) {
  let name = '박준하';
  const bodies: unknown[] = [];
  server.use(
    http.get('/api/me', () => HttpResponse.json({ id: 42, name })),
    http.patch('/api/me', async ({ request }) => {
      const body = (await request.json()) as { name: string };
      bodies.push(body);
      if (patchResponse) return patchResponse();
      name = body.name;
      return HttpResponse.json({ id: 42, name });
    }),
  );
  return bodies;
}

async function openMyInfo(path = '/teams/7', teams = teamsOk) {
  server.use(refreshOk, teams);
  // 팀 탭에는 팀 정보, 팀원 같은 API도 있다. 내 정보와 팀 목록은 이 파일의 흉내가 맡는다
  if (path === '/teams/7') teamTabServer({ omitAccount: true });
  const app = openApp(path);
  const region = await screen.findByRole('region', { name: '내 정보' });
  const row = await within(region).findByRole('button', { name: /이름.*박준하/ });
  return { ...app, region, row };
}

async function openSheet() {
  const opened = await openMyInfo();
  fireEvent.click(opened.row);
  const sheet = await screen.findByRole('dialog', { name: '이름 바꾸기' });
  const input = within(sheet).getByRole('textbox', { name: '이름' });
  return { ...opened, sheet, input };
}

describe('내 정보 묶음', () => {
  it('팀 탭에 이름 행(꺾쇠)과 "로그아웃" 글자 버튼이 있다', async () => {
    meServer();
    const { region, row } = await openMyInfo();
    expect(within(row).getByTestId('row-chevron')).toBeInTheDocument();
    expect(within(region).getByRole('button', { name: '로그아웃' })).toHaveAttribute('data-variant', 'text');
    expect(screen.getByTestId('screen-team')).toBeInTheDocument();
  });

  it('팀이 없을 때 화면에도 있다', async () => {
    meServer();
    await openMyInfo(
      '/teams',
      http.get('/api/teams', () => HttpResponse.json([])),
    );
    expect(screen.getByTestId('screen-no-team')).toBeInTheDocument();
  });

  it('내 정보를 불러오지 못해도 로그아웃할 수 있고, 다시 불러올 수 있다', async () => {
    server.use(
      refreshOk,
      teamsOk,
      http.get('/api/me', () => HttpResponse.json({ code: 'INTERNAL' }, { status: 500 })),
    );
    teamTabServer({ omitAccount: true });
    openApp('/teams/7');
    const region = await screen.findByRole('region', { name: '내 정보' });
    expect(await within(region).findByRole('button', { name: '다시 불러오기' })).toBeInTheDocument();
    expect(within(region).getByRole('button', { name: '로그아웃' })).toBeInTheDocument();
  });
});

describe('이름 바꾸기', () => {
  it('이름 행을 누르면 지금 이름이 채워진 시트가 열리고, 규칙 안내와 글자 수가 있다', async () => {
    meServer();
    const { sheet, input } = await openSheet();
    expect(input).toHaveValue('박준하');
    expect(input).toHaveAccessibleDescription('한글과 영문만, 20자까지');
    expect(within(sheet).getByTestId('char-count')).toHaveTextContent('3/20');
    expect(within(sheet).getByRole('button', { name: '저장' })).toHaveAttribute('data-variant', 'primary');
  });

  it('저장하면 시트를 닫고 "이름을 바꿨어요"를 띄우며, 행의 이름이 바뀐다', async () => {
    const bodies = meServer();
    const { sheet, input, region } = await openSheet();
    fireEvent.change(input, { target: { value: '준하' } });
    fireEvent.click(within(sheet).getByRole('button', { name: '저장' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '이름 바꾸기' })).not.toBeInTheDocument());
    expect(await screen.findByText('이름을 바꿨어요')).toBeInTheDocument();
    expect(await within(region).findByRole('button', { name: /이름.*준하/ })).toBeInTheDocument();
    expect(bodies).toEqual([{ name: '준하' }]);
  });

  it('규칙에 맞지 않으면 보내지 않고 칸 아래에 알린다', async () => {
    const bodies = meServer();
    const { sheet, input } = await openSheet();
    fireEvent.change(input, { target: { value: '준하2' } });
    fireEvent.click(within(sheet).getByRole('button', { name: '저장' }));
    expect(await within(sheet).findByRole('alert')).toHaveTextContent('한글과 영문만 20자까지 쓸 수 있어요');
    expect(bodies).toEqual([]);
  });

  it('저장에 실패하면 시트를 닫지 않고 오류를 보여 준다', async () => {
    meServer(() => HttpResponse.json({ code: 'SERVER_BUSY' }, { status: 503 }));
    const { sheet, input } = await openSheet();
    fireEvent.change(input, { target: { value: '준하' } });
    fireEvent.click(within(sheet).getByRole('button', { name: '저장' }));
    expect(await within(sheet).findByRole('alert')).toHaveTextContent('지금 사용하는 사람이 많아요');
    expect(input).toHaveValue('준하');
  });

  it('저장하지 않고 닫았다가 다시 열면 지금 이름이 채워진다', async () => {
    meServer();
    const { sheet, input, row } = await openSheet();
    fireEvent.change(input, { target: { value: '준하' } });
    fireEvent.click(within(sheet).getByRole('button', { name: '닫기' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    fireEvent.click(row);
    const again = await screen.findByRole('dialog', { name: '이름 바꾸기' });
    expect(within(again).getByRole('textbox', { name: '이름' })).toHaveValue('박준하');
  });
});

describe('로그아웃', () => {
  it.each([
    ['성공', () => new HttpResponse(null, { status: 204 })],
    ['실패', () => HttpResponse.error()],
  ])('확인 없이 로그아웃 API를 부르고(%s), 토큰과 서버 데이터를 비우고 /login으로 간다', async (_, respond) => {
    meServer();
    let calls = 0;
    server.use(
      http.post('/api/auth/logout', () => {
        calls += 1;
        return respond();
      }),
    );
    const { router, queryClient, region } = await openMyInfo();
    fireEvent.click(within(region).getByRole('button', { name: '로그아웃' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(calls).toBe(1);
    expect(getAccessToken()).toBeNull();
    expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
  });
});
