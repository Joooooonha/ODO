import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { openApp, refreshFail } from '../test/openApp';
import { server } from '../test/server';

// 12_Account_spec.md 화면 섹션의 "로그인", "로그인 화면의 주소 값". DESIGN.md 2번 "외부 브랜드 색"

async function openLogin(path: string) {
  server.use(refreshFail);
  openApp(path);
  return screen.findByRole('link', { name: '카카오 로그인' });
}

describe('로그인 화면', () => {
  it('"ODO", 한 줄 소개, 안내, 카카오 로그인 버튼을 보여 준다', async () => {
    const button = await openLogin('/login');
    expect(screen.getByRole('heading', { level: 1, name: 'ODO' })).toBeInTheDocument();
    expect(screen.getByText('공지, 연습 영상, 일정을 팀 하나에 모아요')).toBeInTheDocument();
    expect(screen.getByText('카카오 계정으로 바로 시작해요')).toBeInTheDocument();
    // 말풍선 심볼이 버튼 안에 있고, 화면 읽기 프로그램에서는 숨긴다(심볼 파일의 형식은 정하지 않는다)
    const symbol = screen.getByTestId('kakao-symbol');
    expect(button).toContainElement(symbol);
    expect(symbol).toHaveAttribute('aria-hidden', 'true');
  });

  it('안내나 오류가 없으면 아무것도 보여 주지 않는다', async () => {
    await openLogin('/login');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByText('다시 로그인해 주세요')).not.toBeInTheDocument();
  });

  it('가려던 경로가 없으면 redirect 없이 카카오 로그인 시작 주소로 간다(페이지 이동 링크)', async () => {
    const button = await openLogin('/login');
    expect(button).toHaveAttribute('href', '/oauth2/authorization/kakao');
  });

  it('가려던 경로를 redirect로 넘긴다', async () => {
    const button = await openLogin('/login?next=%2Finvite%2Fabc123');
    expect(button).toHaveAttribute('href', '/oauth2/authorization/kakao?redirect=%2Finvite%2Fabc123');
  });

  it.each(['https://evil.com', '//evil.com', '/\\evil.com', 'javascript:alert(1)', '/..//evil.com', 'evil.com'])(
    '주소의 next가 %s면 redirect를 넘기지 않는다(open redirect 방지)',
    async (next) => {
      const button = await openLogin(`/login?next=${encodeURIComponent(next)}`);
      expect(button).toHaveAttribute('href', '/oauth2/authorization/kakao');
    },
  );

  it('카카오 로그인에 실패해 돌아오면 오류 안내를 보여 준다', async () => {
    await openLogin('/login?error=login_failed');
    expect(screen.getByRole('alert')).toHaveTextContent('로그인하지 못했어요. 다시 시도해 주세요');
  });

  it('로그인이 만료되어 왔으면 "다시 로그인해 주세요"를 정보로 보여 준다(오류가 아니다)', async () => {
    await openLogin('/login?reason=expired&next=%2Fteams%2F7');
    // 화면에는 연결 끊김 띠의 빈 안내 영역도 있으므로, 글자를 찾아 안내(status)인지 확인한다
    expect(screen.getByText('다시 로그인해 주세요')).toHaveAttribute('role', 'status');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
