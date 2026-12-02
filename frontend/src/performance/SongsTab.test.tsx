import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { openApp, refreshOk } from '../test/openApp';
import { HYPE_BOY, SUPERNOVA, performanceServer } from '../test/performanceApi';
import { server } from '../test/server';

// 06_Performance_spec.md 화면 섹션의 "곡 탭", "상태별 화면". API: 곡 목록, 만들기, 수정, 삭제

async function openSongs(options: Parameters<typeof performanceServer>[0] = {}) {
  server.use(refreshOk);
  const api = performanceServer(options);
  const app = openApp('/teams/7/performances/3/songs');
  await screen.findByRole('heading', { level: 1, name: '2026 정기공연' });
  await screen.findByText('Hype Boy (Remix)');
  return { ...app, api };
}

const songSection = (name: string) => screen.getByRole('region', { name });

describe('곡 탭: 목록', () => {
  it('곡마다 흰 묶음 하나(만든 순서)에 이름과 "담당 기수 이름"을 보여 준다', async () => {
    await openSongs();
    expect(screen.getByTestId('screen-performance-songs')).toBeInTheDocument();
    const first = songSection('Hype Boy (Remix)');
    expect(first).toHaveAttribute('data-tone', 'white');
    expect(within(first).getByText('담당 24기 박준하')).toBeInTheDocument();
    expect(within(songSection('Supernova')).getByText('담당 23기 김서연')).toBeInTheDocument();
    const names = screen
      .getAllByRole('region')
      .map((region) => region.getAttribute('aria-label') ?? region.textContent);
    expect(names.indexOf('Hype Boy (Remix)')).toBeLessThan(names.indexOf('Supernova'));
  });

  it('1차에는 곡 상세가 없어 곡 묶음은 누를 수 없다(링크도 버튼도 아니다)', async () => {
    await openSongs();
    const other = songSection('Supernova');
    expect(within(other).queryByRole('link')).not.toBeInTheDocument();
    expect(within(other).queryByRole('button')).not.toBeInTheDocument();
  });

  it('내가 담당 디렉터인 곡에만 "곡 더 보기" 버튼이 있다', async () => {
    await openSongs();
    expect(within(songSection('Hype Boy (Remix)')).getByRole('button', { name: '곡 더 보기' })).toBeInTheDocument();
    expect(within(songSection('Supernova')).queryByRole('button', { name: '곡 더 보기' })).not.toBeInTheDocument();
  });

  it('명단에서 담당 디렉터의 기수를 알 수 없으면 이름만 쓴다', async () => {
    await openSongs({ roster: [] });
    expect(within(songSection('Hype Boy (Remix)')).getByText('담당 박준하')).toBeInTheDocument();
  });

  it('디렉터에게는 아래 고정 주요 버튼 "곡 만들기"가 있고, 팀원에게는 없다', async () => {
    await openSongs({ performanceRole: 'DIRECTOR' });
    expect(screen.getByRole('button', { name: '곡 만들기' })).toHaveAttribute('data-variant', 'primary');
  });

  it('팀원에게는 "곡 만들기"가 없다', async () => {
    await openSongs({ performanceRole: 'MEMBER' });
    expect(screen.queryByRole('button', { name: '곡 만들기' })).not.toBeInTheDocument();
  });
});

describe('곡 만들기', () => {
  async function openCreateSheet(options?: Parameters<typeof performanceServer>[0]) {
    const opened = await openSongs(options);
    fireEvent.click(screen.getByRole('button', { name: '곡 만들기' }));
    const sheet = await screen.findByRole('dialog', { name: '곡 만들기' });
    return { ...opened, sheet, input: within(sheet).getByRole('textbox', { name: '곡 이름' }) };
  }

  it('시트에 곡 이름 칸(안내 문구 예시, 글자 수)과 주요 버튼 "곡 만들기"가 있다', async () => {
    const { sheet, input } = await openCreateSheet();
    expect(input).toHaveAttribute('placeholder', 'Hype Boy (Remix)');
    expect(within(sheet).getByTestId('char-count')).toHaveTextContent('0/100');
    expect(within(sheet).getByRole('button', { name: '곡 만들기' })).toHaveAttribute('data-variant', 'primary');
  });

  it('만들면 시트를 닫고 목록 끝에 새 곡을 넣으며 토스트를 띄운다(앞뒤 공백은 지운다)', async () => {
    const { api, sheet, input } = await openCreateSheet();
    fireEvent.change(input, { target: { value: '  Ditto ' } });
    fireEvent.click(within(sheet).getByRole('button', { name: '곡 만들기' }));
    expect(await screen.findByText('곡을 만들었어요')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '곡 만들기' })).not.toBeInTheDocument());
    expect(api.bodies).toEqual([{ name: 'Ditto' }]);
    expect(await screen.findByRole('region', { name: 'Ditto' })).toBeInTheDocument();
  });

  it('이모지가 있으면 보내지 않고 칸 아래에 알린다', async () => {
    const { api, sheet, input } = await openCreateSheet();
    fireEvent.change(input, { target: { value: '곡😀' } });
    fireEvent.click(within(sheet).getByRole('button', { name: '곡 만들기' }));
    expect(await within(sheet).findByRole('alert')).toHaveTextContent('이모지 없이 100자까지 써 주세요');
    expect(api.bodies).toEqual([]);
  });

  it('서버가 INVALID_SONG_NAME으로 거절하면 같은 문구를 칸 아래에 알린다', async () => {
    const { sheet, input } = await openCreateSheet({
      createSongResponse: () => HttpResponse.json({ code: 'INVALID_SONG_NAME' }, { status: 400 }),
    });
    fireEvent.change(input, { target: { value: 'Ditto' } });
    fireEvent.click(within(sheet).getByRole('button', { name: '곡 만들기' }));
    expect(await within(sheet).findByRole('alert')).toHaveTextContent('이모지 없이 100자까지 써 주세요');
    expect(input).toHaveAttribute('aria-invalid', 'true');
  });

  it('디렉터가 아니라는 응답(403)이면 토스트를 띄우고 시트를 닫으며 "곡 만들기" 버튼이 사라진다', async () => {
    const { api, sheet, input } = await openCreateSheet({
      createSongResponse: () => HttpResponse.json({ code: 'NOT_DIRECTOR' }, { status: 403 }),
    });
    server.use(
      http.get('/api/performances/3', () =>
        HttpResponse.json({ id: 3, teamId: 7, name: '2026 정기공연', description: null, myRole: 'MEMBER' }),
      ),
    );
    fireEvent.change(input, { target: { value: 'Ditto' } });
    fireEvent.click(within(sheet).getByRole('button', { name: '곡 만들기' }));
    expect(await screen.findByText('이 일을 할 권한이 없어요')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '곡 만들기' })).not.toBeInTheDocument());
    await waitFor(() => expect(screen.queryByRole('button', { name: '곡 만들기' })).not.toBeInTheDocument());
    expect(api.calls).toEqual(['POST /api/performances/3/songs']);
  });

  it('다른 오류면 시트 안에 공통 문구를 보여 주고 입력한 이름은 그대로 둔다', async () => {
    const { sheet, input } = await openCreateSheet({
      createSongResponse: () => HttpResponse.json({ code: 'SERVER_BUSY' }, { status: 503 }),
    });
    fireEvent.change(input, { target: { value: 'Ditto' } });
    fireEvent.click(within(sheet).getByRole('button', { name: '곡 만들기' }));
    expect(await within(sheet).findByRole('alert')).toHaveTextContent('지금 사용하는 사람이 많아요');
    expect(input).toHaveValue('Ditto');
  });
});

describe('곡 이름 수정과 삭제(담당 디렉터)', () => {
  async function openMenu() {
    const opened = await openSongs();
    fireEvent.click(within(songSection('Hype Boy (Remix)')).getByRole('button', { name: '곡 더 보기' }));
    const menu = await screen.findByRole('dialog', { name: '곡 더 보기' });
    return { ...opened, menu };
  }

  it('메뉴는 "이름 수정"과 맨 아래 위험 색의 "삭제"다', async () => {
    const { menu } = await openMenu();
    const items = within(menu)
      .getAllByRole('button')
      .filter((b) => ['이름 수정', '삭제'].includes(b.textContent ?? ''));
    expect(items.map((item) => item.textContent)).toEqual(['이름 수정', '삭제']);
    expect(items[1]).toHaveAttribute('data-danger', 'true');
  });

  it('"이름 수정"은 지금 이름이 채워진 시트를 열고, 저장하면 이름이 바뀌며 토스트를 띄운다', async () => {
    const { api, menu } = await openMenu();
    fireEvent.click(within(menu).getByRole('button', { name: '이름 수정' }));
    const sheet = await screen.findByRole('dialog', { name: '이름 수정' });
    const input = within(sheet).getByRole('textbox', { name: '곡 이름' });
    expect(input).toHaveValue('Hype Boy (Remix)');
    fireEvent.change(input, { target: { value: 'Hype Boy (Live ver.)' } });
    fireEvent.click(within(sheet).getByRole('button', { name: '저장' }));
    expect(await screen.findByText('곡 이름을 바꿨어요')).toBeInTheDocument();
    expect(await screen.findByRole('region', { name: 'Hype Boy (Live ver.)' })).toBeInTheDocument();
    expect(api.calls).toEqual(['PUT /api/songs/12']);
    expect(api.bodies).toEqual([{ name: 'Hype Boy (Live ver.)' }]);
  });

  it('"삭제"는 확인 대화상자를 거친다: 제목, 설명, "취소"와 "삭제"', async () => {
    const { api, menu } = await openMenu();
    fireEvent.click(within(menu).getByRole('button', { name: '삭제' }));
    const dialog = await screen.findByRole('alertdialog', { name: '이 곡을 삭제할까요?' });
    expect(dialog).toHaveAccessibleDescription('이 곡의 연습 영상은 남아요');
    expect(within(dialog).getByRole('button', { name: '삭제' })).toHaveAttribute('data-variant', 'danger');
    fireEvent.click(within(dialog).getByRole('button', { name: '취소' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(api.calls).toEqual([]);
    expect(screen.getByRole('region', { name: 'Hype Boy (Remix)' })).toBeInTheDocument();
  });

  it('삭제를 확인하면 곡을 지우고 목록에서 빼며 토스트를 띄운다', async () => {
    const { api, menu } = await openMenu();
    fireEvent.click(within(menu).getByRole('button', { name: '삭제' }));
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: '삭제' }));
    expect(await screen.findByText('곡을 삭제했어요')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Hype Boy (Remix)' })).not.toBeInTheDocument());
    expect(api.calls).toEqual(['DELETE /api/songs/12']);
    expect(screen.getByRole('region', { name: 'Supernova' })).toBeInTheDocument();
  });

  it('이미 없는 곡(404)이면 알리고 목록을 다시 불러온다', async () => {
    server.use(refreshOk);
    const api = performanceServer({
      deleteSongResponse: () => HttpResponse.json({ code: 'SONG_NOT_FOUND' }, { status: 404 }),
    });
    openApp('/teams/7/performances/3/songs');
    fireEvent.click(
      await within(await screen.findByRole('region', { name: 'Hype Boy (Remix)' })).findByRole('button', {
        name: '곡 더 보기',
      }),
    );
    const menu = await screen.findByRole('dialog', { name: '곡 더 보기' });
    fireEvent.click(within(menu).getByRole('button', { name: '삭제' }));
    api.songs = [SUPERNOVA];
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: '삭제' }));
    expect(await screen.findByText('이미 없는 곡이에요')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Hype Boy (Remix)' })).not.toBeInTheDocument());
  });

  it('담당 디렉터가 아니라는 응답(403)이면 토스트를 띄우고 목록을 다시 불러온다', async () => {
    server.use(refreshOk);
    const api = performanceServer({
      updateSongResponse: () => HttpResponse.json({ code: 'NOT_SONG_DIRECTOR' }, { status: 403 }),
    });
    openApp('/teams/7/performances/3/songs');
    fireEvent.click(
      await within(await screen.findByRole('region', { name: 'Hype Boy (Remix)' })).findByRole('button', {
        name: '곡 더 보기',
      }),
    );
    fireEvent.click(
      within(await screen.findByRole('dialog', { name: '곡 더 보기' })).getByRole('button', { name: '이름 수정' }),
    );
    const sheet = await screen.findByRole('dialog', { name: '이름 수정' });
    api.songs = [{ ...HYPE_BOY, mine: false }, SUPERNOVA];
    fireEvent.click(within(sheet).getByRole('button', { name: '저장' }));
    expect(await screen.findByText('이 일을 할 권한이 없어요')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '이름 수정' })).not.toBeInTheDocument());
    await waitFor(() =>
      expect(
        within(screen.getByRole('region', { name: 'Hype Boy (Remix)' })).queryByRole('button', { name: '곡 더 보기' }),
      ).not.toBeInTheDocument(),
    );
  });

  it('삭제가 403이면 토스트를 띄우고 곡 목록과 공연 상세를 다시 불러와, 디렉터가 아니면 "곡 만들기"가 사라진다', async () => {
    const { api } = await openSongs({ performanceRole: 'DIRECTOR' });
    expect(screen.getByRole('button', { name: '곡 만들기' })).toBeInTheDocument();
    fireEvent.click(within(songSection('Hype Boy (Remix)')).getByRole('button', { name: '곡 더 보기' }));
    const menu = await screen.findByRole('dialog', { name: '곡 더 보기' });
    server.use(
      http.get('/api/performances/3', () =>
        HttpResponse.json({ id: 3, teamId: 7, name: '2026 정기공연', description: null, myRole: 'MEMBER' }),
      ),
      http.delete('/api/songs/12', () => HttpResponse.json({ code: 'NOT_SONG_DIRECTOR' }, { status: 403 })),
    );
    api.songs = [{ ...HYPE_BOY, mine: false }, SUPERNOVA];
    fireEvent.click(within(menu).getByRole('button', { name: '삭제' }));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: '삭제' }));
    expect(await screen.findByText('이 일을 할 권한이 없어요')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('button', { name: '곡 만들기' })).not.toBeInTheDocument());
    await waitFor(() =>
      expect(
        within(screen.getByRole('region', { name: 'Hype Boy (Remix)' })).queryByRole('button', { name: '곡 더 보기' }),
      ).not.toBeInTheDocument(),
    );
  });
});

describe('곡이 없을 때와 상태 화면', () => {
  it('디렉터: "첫 곡을 만들어 보세요", 설명, "곡 만들기"', async () => {
    server.use(refreshOk);
    performanceServer({ songs: [], performanceRole: 'DIRECTOR' });
    openApp('/teams/7/performances/3/songs');
    expect(await screen.findByText('첫 곡을 만들어 보세요')).toBeInTheDocument();
    expect(screen.getByText('연습 영상은 곡을 고른 뒤 올릴 수 있어요')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '곡 만들기' })).toBeInTheDocument();
  });

  it('팀원: "디렉터가 곡을 만들면 여기에 보여요"만, 곡 만들기 버튼 없음', async () => {
    server.use(refreshOk);
    performanceServer({ songs: [], performanceRole: 'MEMBER' });
    openApp('/teams/7/performances/3/songs');
    expect(await screen.findByText('디렉터가 곡을 만들면 여기에 보여요')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '곡 만들기' })).not.toBeInTheDocument();
  });

  it('처음 불러오는 동안 뼈대 화면을 보여 준다', async () => {
    server.use(refreshOk);
    performanceServer();
    server.use(http.get('/api/performances/3/songs', async () => new Promise(() => {})));
    openApp('/teams/7/performances/3/songs');
    expect(await screen.findByRole('status', { name: /불러오는 중/ }, { timeout: 3_000 })).toBeInTheDocument();
  });

  it('불러오지 못하면 "불러오지 못했어요"와 다시 불러오기를 보여 주고, 누르면 채운다', async () => {
    server.use(refreshOk);
    const api = performanceServer();
    // 포커스 변화로 새로 읽어도 결과가 같도록, 호출 횟수가 아니라 "다시 불러오기"를 누른 뒤부터 성공하게 한다
    let failing = true;
    server.use(
      http.get('/api/performances/3/songs', () =>
        failing ? HttpResponse.json({ code: 'INTERNAL' }, { status: 500 }) : HttpResponse.json(api.songs),
      ),
    );
    openApp('/teams/7/performances/3/songs');
    const retry = await screen.findByRole('button', { name: '다시 불러오기' });
    failing = false;
    fireEvent.click(retry);
    expect(await screen.findByRole('region', { name: 'Hype Boy (Remix)' })).toBeInTheDocument();
  });
});
