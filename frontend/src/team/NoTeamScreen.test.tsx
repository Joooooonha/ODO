import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { openApp, refreshOk } from '../test/openApp';
import { server } from '../test/server';
import { PENDING_REQUEST, teamServer } from '../test/teamApi';

// 02_TeamSpace_spec.md 화면 섹션의 "팀이 없을 때"

async function openNoTeam(options: Parameters<typeof teamServer>[0] = {}) {
  server.use(refreshOk);
  const api = teamServer(options);
  const app = openApp('/teams');
  await screen.findByText('아직 속한 팀이 없어요');
  return { ...app, api };
}

const pendingRegion = () => screen.findByRole('region', { name: /대기 중인 입장 요청/ });

describe('팀이 없을 때', () => {
  it('안내와 "팀 만들기", 내 정보를 보여 준다', async () => {
    await openNoTeam();
    expect(screen.getByTestId('screen-no-team')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '아직 속한 팀이 없어요' })).toBeInTheDocument();
    expect(screen.getByText('팀장에게 초대 링크를 받아 열거나, 새 팀을 만들어 보세요')).toBeInTheDocument();
    const create = screen.getByRole('link', { name: '팀 만들기' });
    expect(create).toHaveAttribute('href', '/teams/new');
    expect(create).toHaveAttribute('data-variant', 'primary');
    expect(await screen.findByRole('region', { name: '내 정보' })).toBeInTheDocument();
  });

  it('대기 중인 요청이 없으면 그 묶음이 없다', async () => {
    await openNoTeam();
    await screen.findByRole('region', { name: '내 정보' });
    expect(screen.queryByRole('region', { name: /대기 중인 입장 요청/ })).not.toBeInTheDocument();
  });

  it('대기 중인 요청은 팀 이름, 요청한 날(한국 시간), "취소"를 보여 준다', async () => {
    await openNoTeam({ requests: [PENDING_REQUEST] });
    const region = await pendingRegion();
    expect(within(region).getByText('브레이킹 크루')).toBeInTheDocument();
    expect(within(region).getByText('11월 26일 요청 · 승인을 기다리는 중')).toBeInTheDocument();
    expect(within(region).getByRole('button', { name: /취소/ })).toHaveAttribute('data-size', 'small');
  });

  it('"취소"를 누르면 확인 없이 취소하고, 행을 빼고 토스트를 띄운다', async () => {
    const { api } = await openNoTeam({ requests: [PENDING_REQUEST] });
    fireEvent.click(within(await pendingRegion()).getByRole('button', { name: /취소/ }));
    expect(await screen.findByText('입장 요청을 취소했어요')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('브레이킹 크루')).not.toBeInTheDocument());
    expect(api.calls).toEqual(['DELETE /api/join-requests/31']);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('이미 처리된 요청이면 알려 주고 목록을 다시 불러온다', async () => {
    const { api } = await openNoTeam({
      requests: [PENDING_REQUEST],
      cancel: () => HttpResponse.json({ code: 'REQUEST_NOT_PENDING' }, { status: 409 }),
    });
    const button = within(await pendingRegion()).getByRole('button', { name: /취소/ });
    api.requests = [];
    fireEvent.click(button);
    expect(await screen.findByText('이미 처리된 요청이에요')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('브레이킹 크루')).not.toBeInTheDocument());
  });

  it('그사이 승인되어 팀이 생겼으면 다시 불러와 팀 메뉴가 그 팀을 가리킨다', async () => {
    const { api } = await openNoTeam({
      requests: [PENDING_REQUEST],
      cancel: () => HttpResponse.json({ code: 'REQUEST_NOT_PENDING' }, { status: 409 }),
    });
    const button = within(await pendingRegion()).getByRole('button', { name: /취소/ });
    api.requests = [];
    api.teams = [{ id: 9, name: '브레이킹 크루', myRole: 'MEMBER' }];
    fireEvent.click(button);
    const nav = await screen.findByTestId('bottom-nav');
    await waitFor(() => expect(within(nav).getByRole('link', { name: '팀' })).toHaveAttribute('href', '/teams/9'));
  });

  it('취소가 다른 오류로 실패하면 공통 문구를 띄우고 행은 남긴다', async () => {
    await openNoTeam({
      requests: [PENDING_REQUEST],
      cancel: () => HttpResponse.json({ code: 'SERVER_BUSY' }, { status: 503 }),
    });
    fireEvent.click(within(await pendingRegion()).getByRole('button', { name: /취소/ }));
    expect(await screen.findByText(/지금 사용하는 사람이 많아요/)).toBeInTheDocument();
    expect(screen.getByText('브레이킹 크루')).toBeInTheDocument();
  });

  it('요청 목록을 불러오지 못하면 그 자리에서 다시 불러올 수 있고, 팀 만들기는 쓸 수 있다', async () => {
    server.use(refreshOk);
    teamServer();
    server.use(http.get('/api/join-requests/me', () => HttpResponse.json({ code: 'INTERNAL' }, { status: 500 })));
    openApp('/teams');
    expect(await screen.findByRole('button', { name: '다시 불러오기' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '팀 만들기' })).toBeInTheDocument();
  });
});
