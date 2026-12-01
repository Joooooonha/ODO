import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { delay, http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { openApp, refreshOk, teamsOk } from '../test/openApp';
import { server } from '../test/server';

// 12_Account_spec.md 화면 섹션의 "이름 확인", "상태별 화면". API: GET /api/me, PATCH /api/me

const RULE = '한글과 영문만 20자까지 쓸 수 있어요';
const meOk = http.get('/api/me', () => HttpResponse.json({ id: 42, name: '박준하' }));

/** PATCH /api/me를 흉내 내고 받은 본문을 모은다 */
function patchMe(respond: (name: string) => Response = (name) => HttpResponse.json({ id: 42, name })) {
  const bodies: unknown[] = [];
  server.use(
    http.patch('/api/me', async ({ request }) => {
      const body = (await request.json()) as { name: string };
      bodies.push(body);
      return respond(body.name);
    }),
  );
  return bodies;
}

async function openWelcome(path = '/welcome?next=%2Finvite%2Fabc123') {
  server.use(refreshOk, teamsOk, meOk);
  const app = openApp(path);
  const input = await screen.findByRole('textbox', { name: '이름' });
  await waitFor(() => expect(input).toHaveValue('박준하'));
  return { ...app, input };
}

const save = () => fireEvent.click(screen.getByRole('button', { name: '저장' }));
const skip = () => fireEvent.click(screen.getByRole('button', { name: '건너뛰기' }));

describe('이름 확인 화면', () => {
  it('제목과 설명, 정리된 이름이 채워진 칸, 규칙 안내와 글자 수, "저장"과 "건너뛰기"를 보여 준다', async () => {
    const { input } = await openWelcome();
    expect(screen.getByRole('heading', { level: 1, name: '이름을 확인해 주세요' })).toBeInTheDocument();
    expect(screen.getByText('팀원들에게 이 이름으로 보여요. 나중에 팀 탭에서 바꿀 수 있어요')).toBeInTheDocument();
    expect(input).toHaveAccessibleDescription('한글과 영문만, 20자까지');
    expect(screen.getByTestId('char-count')).toHaveTextContent('3/20');
    expect(input).toHaveAttribute('maxlength', '20');
    expect(screen.getByRole('button', { name: '저장' })).toHaveAttribute('data-variant', 'primary');
    expect(screen.getByRole('button', { name: '건너뛰기' })).toHaveAttribute('data-variant', 'text');
  });

  it('저장하면 이름을 보내고 next로 간다(이름을 고쳤어도 확인을 묻지 않는다)', async () => {
    const bodies = patchMe();
    const { router, input } = await openWelcome();
    fireEvent.change(input, { target: { value: '준하' } });
    save();
    expect(await screen.findByTestId('screen-invite')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/invite/abc123');
    expect(bodies).toEqual([{ name: '준하' }]);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('이름을 고치지 않고 저장해도 그 이름을 보내고 간다', async () => {
    const bodies = patchMe();
    const { router } = await openWelcome();
    save();
    await waitFor(() => expect(router.state.location.pathname).toBe('/invite/abc123'));
    expect(bodies).toEqual([{ name: '박준하' }]);
  });

  it('저장하는 동안 버튼에 스피너를 붙이고 다시 보내지 않는다', async () => {
    let calls = 0;
    const { router } = await openWelcome();
    server.use(
      http.patch('/api/me', async () => {
        calls += 1;
        await delay(50);
        return HttpResponse.json({ id: 42, name: '박준하' });
      }),
    );
    save();
    await waitFor(() => expect(screen.getByRole('button', { name: '저장' })).toHaveAttribute('aria-busy', 'true'));
    save();
    await waitFor(() => expect(router.state.location.pathname).toBe('/invite/abc123'));
    expect(calls).toBe(1);
  });

  it('규칙에 맞지 않으면 보내지 않고 칸 아래에 알린다', async () => {
    const bodies = patchMe();
    const { router, input } = await openWelcome();
    fireEvent.change(input, { target: { value: '박 준하' } });
    save();
    expect(await screen.findByRole('alert')).toHaveTextContent(RULE);
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(bodies).toEqual([]);
    expect(router.state.location.pathname).toBe('/welcome');
  });

  it('서버가 INVALID_NAME으로 거절하면 칸 아래에 같은 문구를 보여 준다', async () => {
    patchMe(() => HttpResponse.json({ code: 'INVALID_NAME' }, { status: 400 }));
    const { router, input } = await openWelcome();
    save();
    expect(await screen.findByRole('alert')).toHaveTextContent(RULE);
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(router.state.location.pathname).toBe('/welcome');
  });

  it('저장이 다른 오류로 실패하면 공통 문구를 보여 주고, 입력한 이름은 그대로 둔다', async () => {
    patchMe(() => HttpResponse.json({ code: 'SERVER_BUSY' }, { status: 503 }));
    const { router, input } = await openWelcome();
    fireEvent.change(input, { target: { value: '준하' } });
    save();
    expect(await screen.findByRole('alert')).toHaveTextContent('지금 사용하는 사람이 많아요');
    expect(input).toHaveValue('준하');
    expect(router.state.location.pathname).toBe('/welcome');
  });

  it('"건너뛰기"는 이름을 보내지 않고 next로 간다(이름을 고쳤어도 묻지 않는다)', async () => {
    const bodies = patchMe();
    const { router, input } = await openWelcome();
    fireEvent.change(input, { target: { value: '준하' } });
    skip();
    await waitFor(() => expect(router.state.location.pathname).toBe('/invite/abc123'));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(bodies).toEqual([]);
  });

  it('이름을 고친 채 다른 화면으로 가려 하면 "쓰던 내용을 버릴까요?"를 묻는다', async () => {
    const { router, input } = await openWelcome();
    fireEvent.change(input, { target: { value: '준하' } });
    await act(async () => void router.navigate({ href: '/' }));
    expect(await screen.findByRole('alertdialog', { name: '쓰던 내용을 버릴까요?' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/welcome');
  });

  describe('이동하기 직전의 돌아갈 주소 검사(open redirect 방지)', () => {
    const unsafe = [
      'https://evil.com',
      '//evil.com',
      '/\\evil.com',
      'javascript:alert(1)',
      '/..//evil.com',
      'evil.com',
    ];

    it.each(unsafe)('next가 %s면 건너뛰기는 홈으로 간다', async (next) => {
      const { router } = await openWelcome(`/welcome?next=${encodeURIComponent(next)}`);
      skip();
      expect(await screen.findByTestId('screen-home')).toBeInTheDocument();
      expect(router.state.location.pathname).toBe('/');
    });

    it.each(unsafe)('next가 %s면 저장 뒤에도 홈으로 간다', async (next) => {
      patchMe();
      const { router } = await openWelcome(`/welcome?next=${encodeURIComponent(next)}`);
      save();
      expect(await screen.findByTestId('screen-home')).toBeInTheDocument();
      expect(router.state.location.pathname).toBe('/');
    });

    it('next가 없으면 홈으로 간다', async () => {
      const { router } = await openWelcome('/welcome');
      skip();
      await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    });
  });

  it('내 정보를 불러오지 못하면 빈 칸과 공통 오류, "다시 불러오기"를 보여 주고, 누르면 채운다', async () => {
    let calls = 0;
    server.use(
      refreshOk,
      teamsOk,
      http.get('/api/me', () => {
        calls += 1;
        // 조회는 서버가 바쁘면 한 번 다시 시도하므로, 두 번 실패하게 한다
        return calls <= 2
          ? HttpResponse.json({ code: 'SERVER_BUSY' }, { status: 503 })
          : HttpResponse.json({ id: 42, name: '박준하' });
      }),
    );
    openApp('/welcome');
    const alert = await screen.findByRole('alert', undefined, { timeout: 5_000 });
    expect(alert).toHaveTextContent('지금 사용하는 사람이 많아요');
    const input = screen.getByRole('textbox', { name: '이름' });
    expect(input).toHaveValue('');
    fireEvent.click(within(document.body).getByRole('button', { name: '다시 불러오기' }));
    await waitFor(() => expect(input).toHaveValue('박준하'));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
