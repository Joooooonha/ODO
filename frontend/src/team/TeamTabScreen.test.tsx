import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { openApp, refreshOk } from '../test/openApp';
import { server } from '../test/server';
import { LEADER, MEMBER_KIM, REQUEST_JISU, teamTabServer, type FakeMember } from '../test/teamTabApi';

// 02_TeamSpace_spec.md 화면 섹션의 "팀 탭", "상태별 화면". 묶음 순서: 팀 정보, 입장 요청, 초대 링크, 팀원, 연습실, 내 정보

afterEach(() => {
  vi.useRealTimers();
  Reflect.deleteProperty(navigator, 'clipboard');
});

async function openTeamTab(options: Parameters<typeof teamTabServer>[0] = {}) {
  server.use(refreshOk);
  const api = teamTabServer(options);
  const app = openApp('/teams/7');
  await screen.findByRole('region', { name: '팀 정보' });
  return { ...app, api };
}

const region = (name: string | RegExp) => screen.findByRole('region', { name });

function stubClipboard(writeText: (text: string) => Promise<void>) {
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
}

describe('팀 탭: 팀 정보', () => {
  it('팀 이름, 소개(줄바꿈 유지), "팀원 N명 · 나는 팀장"을 보여 준다', async () => {
    await openTeamTab({ description: '매주 화목 연습해요\n장소: 홍대' });
    const info = screen.getByRole('region', { name: '팀 정보' });
    expect(within(info).getByRole('heading', { name: '블랙홀' })).toBeInTheDocument();
    expect(within(info).getByText(/매주 화목 연습해요/)).toBeInTheDocument();
    expect(within(info).getByText('팀원 2명 · 나는 팀장')).toBeInTheDocument();
    expect(screen.getByTestId('screen-team')).toBeInTheDocument();
  });

  it('소개가 없으면 그 줄을 두지 않는다', async () => {
    await openTeamTab({ description: null });
    const info = screen.getByRole('region', { name: '팀 정보' });
    expect(within(info).queryByText('소개가 없어요')).not.toBeInTheDocument();
    // 남는 글 줄은 "팀원 N명 · 나는 …" 하나뿐이다(빈 줄을 두지 않는다)
    expect(info.querySelectorAll('p')).toHaveLength(1);
  });

  it('팀원에게는 "나는 팀원"이라고 쓴다', async () => {
    await openTeamTab({ myRole: 'MEMBER' });
    expect(
      within(screen.getByRole('region', { name: '팀 정보' })).getByText('팀원 2명 · 나는 팀원'),
    ).toBeInTheDocument();
  });
});

describe('팀 탭: 팀장에게만 보이는 묶음', () => {
  it('팀원에게는 입장 요청과 초대 링크 묶음을 두지 않고, 그 API도 부르지 않는다', async () => {
    const { api } = await openTeamTab({ myRole: 'MEMBER', requests: [REQUEST_JISU] });
    await region(/팀원 2/);
    expect(screen.queryByRole('region', { name: /입장 요청/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: '초대 링크' })).not.toBeInTheDocument();
    expect(api.calls).toEqual([]);
  });

  it('팀장이라도 대기 중인 요청이 없으면 입장 요청 묶음이 없다', async () => {
    await openTeamTab();
    await region('초대 링크');
    expect(screen.queryByRole('region', { name: /입장 요청/ })).not.toBeInTheDocument();
  });
});

describe('입장 요청', () => {
  async function openWithRequest(options: Parameters<typeof teamTabServer>[0] = {}) {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-02T03:00:00Z')); // 한국 시간 12월 2일 정오
    const opened = await openTeamTab({ requests: [REQUEST_JISU], ...options });
    const group = await region(/입장 요청 1/);
    return { ...opened, group };
  }

  it('행마다 아바타, "기수 이름", "어제 요청", "거절"과 "승인"을 보여 준다', async () => {
    const { group } = await openWithRequest();
    expect(within(group).getByTestId('avatar')).toBeInTheDocument();
    expect(within(group).getByText('25기 김지수')).toBeInTheDocument();
    expect(within(group).getByText('어제 요청')).toBeInTheDocument();
    expect(within(group).getByRole('button', { name: '김지수 거절' })).toHaveAttribute('data-size', 'small');
    expect(within(group).getByRole('button', { name: '김지수 승인' })).toHaveAttribute('data-size', 'small');
  });

  it('승인하면 확인 없이 승인하고, 행을 빼고 팀원 끝에 넣으며 토스트를 띄운다', async () => {
    const { api, group } = await openWithRequest();
    fireEvent.click(within(group).getByRole('button', { name: '김지수 승인' }));
    expect(await screen.findByText('김지수님을 팀원으로 받았어요')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('region', { name: /입장 요청/ })).not.toBeInTheDocument());
    const members = await region(/^팀원 3/);
    const names = within(members)
      .getAllByText(/기 /)
      .map((node) => node.textContent);
    expect(names).toEqual(['24기 박준하', '23기 김서연', '25기 김지수']);
    expect(screen.getByText('팀원 3명 · 나는 팀장')).toBeInTheDocument();
    expect(api.calls).toContain('POST approve 31');
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('거절하면 확인 없이 거절하고, 행을 빼며 토스트를 띄운다', async () => {
    const { api, group } = await openWithRequest();
    fireEvent.click(within(group).getByRole('button', { name: '김지수 거절' }));
    expect(await screen.findByText('입장 요청을 거절했어요')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('region', { name: /입장 요청/ })).not.toBeInTheDocument());
    expect(api.calls).toContain('POST reject 31');
    expect(screen.getByText('팀원 2명 · 나는 팀장')).toBeInTheDocument();
  });

  it('이미 처리된 요청이면 알리고 목록을 다시 불러온다', async () => {
    const { api, group } = await openWithRequest({
      approve: () => HttpResponse.json({ code: 'REQUEST_NOT_PENDING' }, { status: 409 }),
    });
    api.requests = [];
    fireEvent.click(within(group).getByRole('button', { name: '김지수 승인' }));
    expect(await screen.findByText('이미 처리된 요청이에요')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('region', { name: /입장 요청/ })).not.toBeInTheDocument());
  });

  it('승인하려는 사람이 이미 팀원이면 거절해서 정리하라고 알리고, 요청은 남긴다', async () => {
    const { group } = await openWithRequest({
      approve: () => HttpResponse.json({ code: 'ALREADY_MEMBER' }, { status: 409 }),
    });
    fireEvent.click(within(group).getByRole('button', { name: '김지수 승인' }));
    expect(await screen.findByText('이미 팀원이에요. 거절해서 정리해 주세요')).toBeInTheDocument();
    expect(within(group).getByText('25기 김지수')).toBeInTheDocument();
  });

  it('다른 오류면 공통 문구를 띄우고 요청은 남긴다', async () => {
    const { group } = await openWithRequest({
      reject: () => HttpResponse.json({ code: 'SERVER_BUSY' }, { status: 503 }),
    });
    fireEvent.click(within(group).getByRole('button', { name: '김지수 거절' }));
    expect(await screen.findByText(/지금 사용하는 사람이 많아요/)).toBeInTheDocument();
    expect(within(group).getByText('25기 김지수')).toBeInTheDocument();
  });
});

describe('팀장 묶음을 불러오지 못함(PR 32 리뷰)', () => {
  /** 처음에는 500, 두 번째부터 ok를 주는 응답 */
  function failOnce(path: string, ok: () => Response) {
    let calls = 0;
    server.use(
      http.get(path, () => {
        calls += 1;
        return calls === 1 ? HttpResponse.json({ code: 'INTERNAL' }, { status: 500 }) : ok();
      }),
    );
  }

  it('입장 요청: 묶음에 "불러오지 못했어요"와 다시 불러오기를 보여 주고, 누르면 요청 목록이 나온다', async () => {
    server.use(refreshOk);
    teamTabServer({ requests: [REQUEST_JISU] });
    failOnce('/api/teams/7/join-requests', () => HttpResponse.json([REQUEST_JISU]));
    openApp('/teams/7');
    const group = await region('입장 요청');
    expect(within(group).getByText('불러오지 못했어요')).toBeInTheDocument();
    // 요청이 없다고 오해하지 않게, 요청 목록은 없다
    expect(within(group).queryByText('25기 김지수')).not.toBeInTheDocument();
    fireEvent.click(within(group).getByRole('button', { name: '다시 불러오기' }));
    const loaded = await region(/입장 요청 1/);
    expect(within(loaded).getByText('25기 김지수')).toBeInTheDocument();
    expect(screen.queryByText('불러오지 못했어요')).not.toBeInTheDocument();
  });

  it('초대 링크: 묶음에 "불러오지 못했어요"와 다시 불러오기를 보여 주고, 누르면 링크가 나온다', async () => {
    server.use(refreshOk);
    teamTabServer();
    failOnce('/api/teams/7/invite-code', () => HttpResponse.json({ inviteCode: 'q1w2e3r4' }));
    openApp('/teams/7');
    const group = await region('초대 링크');
    expect(within(group).getByText('불러오지 못했어요')).toBeInTheDocument();
    expect(within(group).queryByRole('button', { name: '복사' })).not.toBeInTheDocument();
    fireEvent.click(within(group).getByRole('button', { name: '다시 불러오기' }));
    expect(await screen.findByText(`${window.location.origin}/invite/q1w2e3r4`)).toBeInTheDocument();
    expect(screen.queryByText('불러오지 못했어요')).not.toBeInTheDocument();
  });

  it('팀원에게는 팀장 묶음이 없으므로 오류 표시도 없다', async () => {
    server.use(refreshOk);
    teamTabServer({ myRole: 'MEMBER' });
    openApp('/teams/7');
    await region('팀 정보');
    await region(/^팀원 2/);
    expect(screen.queryByText('불러오지 못했어요')).not.toBeInTheDocument();
  });
});

describe('초대 링크', () => {
  it('안내, 링크 칸, "복사", "새 링크 만들기"를 보여 준다', async () => {
    await openTeamTab();
    const group = await region('초대 링크');
    expect(within(group).getByText('카카오톡 단체방에 붙여 넣어 보세요')).toBeInTheDocument();
    expect(within(group).getByText(`${window.location.origin}/invite/q1w2e3r4`)).toBeInTheDocument();
    expect(within(group).getByRole('button', { name: '복사' })).toHaveAttribute('data-size', 'small');
    expect(within(group).getByRole('button', { name: '새 링크 만들기' })).toHaveAttribute('data-variant', 'text');
  });

  it('"복사"는 링크를 복사하고 토스트를 띄운다', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    stubClipboard(writeText);
    await openTeamTab();
    fireEvent.click(within(await region('초대 링크')).getByRole('button', { name: '복사' }));
    expect(await screen.findByText('초대 링크를 복사했어요')).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/invite/q1w2e3r4`);
  });

  it('브라우저가 복사를 막으면 직접 복사하라고 알린다', async () => {
    stubClipboard(() => Promise.reject(new Error('denied')));
    await openTeamTab();
    fireEvent.click(within(await region('초대 링크')).getByRole('button', { name: '복사' }));
    expect(await screen.findByText('복사하지 못했어요. 링크를 직접 길게 눌러 복사해 주세요')).toBeInTheDocument();
  });

  it('"새 링크 만들기"는 확인 대화상자를 거치고, 만들면 새 링크를 보여 준다', async () => {
    const { api } = await openTeamTab();
    fireEvent.click(within(await region('초대 링크')).getByRole('button', { name: '새 링크 만들기' }));
    const dialog = await screen.findByRole('alertdialog', { name: '새 초대 링크를 만들까요?' });
    expect(dialog).toHaveAccessibleDescription('지금 링크로는 더 들어올 수 없어요. 이미 온 입장 요청은 그대로 남아요');
    expect(within(dialog).getByRole('button', { name: '취소' })).toBeInTheDocument();
    expect(api.calls).not.toContain('POST /api/teams/7/invite-code');
    fireEvent.click(within(dialog).getByRole('button', { name: '새 링크 만들기' }));
    expect(await screen.findByText(`${window.location.origin}/invite/n3wc0de9`)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
  });

  it('확인 대화상자에서 "취소"하면 링크는 그대로다', async () => {
    const { api } = await openTeamTab();
    fireEvent.click(within(await region('초대 링크')).getByRole('button', { name: '새 링크 만들기' }));
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: '취소' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(api.calls).not.toContain('POST /api/teams/7/invite-code');
    expect(screen.getByText(`${window.location.origin}/invite/q1w2e3r4`)).toBeInTheDocument();
  });
});

describe('팀원', () => {
  it('"팀원 N" 묶음에 API 순서로, 아바타와 "기수 이름"을 보여 주고 팀장에게만 "팀장" 칩을 둔다', async () => {
    const noGeneration: FakeMember = { accountId: 52, name: 'Jun', generation: null, role: 'MEMBER' };
    await openTeamTab({ members: [LEADER, MEMBER_KIM, noGeneration] });
    const members = await region(/^팀원 3/);
    expect(within(members).getAllByTestId('avatar')).toHaveLength(3);
    const rows = within(members).getAllByText(/박준하|김서연|Jun/);
    expect(rows.map((row) => row.textContent)).toEqual(['24기 박준하', '23기 김서연', 'Jun']);
    expect(within(members).getAllByText('팀장')).toHaveLength(1);
    expect(within(members).getByText('팀장')).toHaveAttribute('data-tone', 'neutral');
  });
});

describe('연습실', () => {
  it('"저장된 연습실 4곳" 행이 연습실 목록으로 가는 링크다', async () => {
    await openTeamTab({ rooms: 4 });
    const link = await screen.findByRole('link', { name: /연습실/ });
    expect(link).toHaveAttribute('href', '/teams/7/practice-rooms');
    expect(within(link).getByText('저장된 연습실 4곳')).toBeInTheDocument();
    expect(within(link).getByTestId('row-chevron')).toBeInTheDocument();
  });

  it('연습실이 없으면 그렇게 알린다', async () => {
    await openTeamTab({ rooms: 0 });
    expect(await screen.findByText('아직 저장된 연습실이 없어요')).toBeInTheDocument();
  });

  it('목록을 불러오지 못해도 팀 탭은 그대로이고, 개수 없이 "연습실"만 보여 준다', async () => {
    await openTeamTab({ rooms: null });
    const link = await screen.findByRole('link', { name: '연습실' });
    expect(link).toHaveAttribute('href', '/teams/7/practice-rooms');
    expect(screen.queryByText(/저장된 연습실/)).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: '팀 정보' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '다시 불러오기' })).not.toBeInTheDocument();
  });
});

describe('내 정보: 이 팀에서 내 기수', () => {
  async function openGenerationSheet(options: Parameters<typeof teamTabServer>[0] = {}) {
    const opened = await openTeamTab(options);
    const info = await region('내 정보');
    fireEvent.click(await within(info).findByRole('button', { name: /이 팀에서 내 기수/ }));
    const sheet = await screen.findByRole('dialog', { name: '이 팀에서 내 기수' });
    return { ...opened, info, sheet, input: within(sheet).getByRole('textbox', { name: '이 팀에서 내 기수' }) };
  }

  it('이름 행, "이 팀에서 내 기수" 행(지금 기수, 꺾쇠), 로그아웃을 둔다', async () => {
    await openTeamTab();
    const info = await region('내 정보');
    expect(await within(info).findByRole('button', { name: /이름.*박준하/ })).toBeInTheDocument();
    const row = within(info).getByRole('button', { name: /이 팀에서 내 기수.*24기/ });
    expect(within(row).getByTestId('row-chevron')).toBeInTheDocument();
    expect(within(info).getByRole('button', { name: '로그아웃' })).toBeInTheDocument();
  });

  it('기수가 없으면 "없음"이라고 쓴다', async () => {
    await openTeamTab({ members: [{ ...LEADER, generation: null }, MEMBER_KIM] });
    const info = await region('내 정보');
    expect(await within(info).findByRole('button', { name: /이 팀에서 내 기수.*없음/ })).toBeInTheDocument();
  });

  it('시트에는 지금 기수가 채워져 있고 단위 "기"가 붙은 숫자 칸과 "저장"이 있다', async () => {
    const { sheet, input } = await openGenerationSheet();
    expect(input).toHaveValue('24');
    expect(input).toHaveAttribute('inputmode', 'numeric');
    expect(input).toHaveAccessibleDescription('기');
    expect(within(sheet).getByRole('button', { name: '저장' })).toHaveAttribute('data-variant', 'primary');
  });

  it('저장하면 시트를 닫고 "기수를 바꿨어요"를 띄우며, 행과 팀원 목록이 바뀐다', async () => {
    const { api, sheet, input, info } = await openGenerationSheet();
    fireEvent.change(input, { target: { value: '25' } });
    fireEvent.click(within(sheet).getByRole('button', { name: '저장' }));
    expect(await screen.findByText('기수를 바꿨어요')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '이 팀에서 내 기수' })).not.toBeInTheDocument());
    expect(api.bodies).toEqual([{ generation: 25 }]);
    expect(await within(info).findByRole('button', { name: /이 팀에서 내 기수.*25기/ })).toBeInTheDocument();
    expect(within(await region(/^팀원 2/)).getByText('25기 박준하')).toBeInTheDocument();
  });

  it('비우고 저장하면 기수를 비운다(null)', async () => {
    const { api, sheet, input } = await openGenerationSheet();
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.click(within(sheet).getByRole('button', { name: '저장' }));
    await waitFor(() => expect(api.bodies).toEqual([{ generation: null }]));
  });

  it('1~999가 아니면 보내지 않고 칸 아래에 알린다', async () => {
    const { api, sheet, input } = await openGenerationSheet();
    fireEvent.change(input, { target: { value: '1000' } });
    fireEvent.click(within(sheet).getByRole('button', { name: '저장' }));
    expect(await within(sheet).findByRole('alert')).toHaveTextContent('1부터 999까지 숫자로 써 주세요');
    expect(api.bodies).toEqual([]);
  });
});

describe('상태별 화면', () => {
  it('처음 불러오는 동안 뼈대 화면(흰 묶음 자리)을 보여 준다', async () => {
    server.use(refreshOk);
    teamTabServer();
    server.use(http.get('/api/teams/7', async () => new Promise(() => {})));
    openApp('/teams/7');
    expect(await screen.findByRole('status', { name: /불러오는 중/ }, { timeout: 3_000 })).toBeInTheDocument();
    expect(screen.getByTestId('screen-team')).toBeInTheDocument();
  });

  it('팀이 없거나 팀원이 아니면 "찾을 수 없는 팀이에요"와 "홈으로"를 보여 준다', async () => {
    server.use(refreshOk);
    teamTabServer({ teamResponse: () => HttpResponse.json({ code: 'TEAM_NOT_FOUND' }, { status: 404 }) });
    openApp('/teams/7');
    expect(await screen.findByRole('heading', { name: '찾을 수 없는 팀이에요' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '홈으로' })).toHaveAttribute('href', '/');
  });

  it('불러오지 못하면 "불러오지 못했어요"와 다시 불러오기를 보여 주고, 누르면 채운다', async () => {
    server.use(refreshOk);
    let calls = 0;
    teamTabServer();
    server.use(
      http.get('/api/teams/7', () => {
        calls += 1;
        return calls === 1
          ? HttpResponse.json({ code: 'INTERNAL' }, { status: 500 })
          : HttpResponse.json({ id: 7, name: '블랙홀', description: null, leaderName: '박준하', myRole: 'LEADER' });
      }),
    );
    openApp('/teams/7');
    fireEvent.click(await screen.findByRole('button', { name: '다시 불러오기' }));
    expect(await screen.findByRole('region', { name: '팀 정보' })).toBeInTheDocument();
    expect(calls).toBe(2);
  });
});
