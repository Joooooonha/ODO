import { Outlet, useLocation, useMatches } from '@tanstack/react-router';
import { useEffect } from 'react';
import styles from './AppShell.module.css';
import { BottomNav } from './BottomNav';
import { navStateOf, teamIdFromPath } from './navigation';
import { applyThemeColor } from './screen';
import { TopBar } from './TopBar';

/** 모든 화면을 감싸는 껍데기: 화면 바탕, 내비게이션, 내용 열 */
export function AppShell() {
  const pathname = useLocation({ select: (location) => location.pathname });
  const background = useMatches({ select: (matches) => matches.at(-1)?.staticData.background }) ?? 'white';
  const nav = navStateOf(pathname);
  // 지금 팀은 화면 주소가 정한다. 주소에 팀이 없는 화면(홈, 알림함)에서 기억해 둔 팀을 쓰는 것은 다음 PR에서 더한다
  const teamId = teamIdFromPath(pathname);
  const showBottomNav = nav?.topLevel ?? false;

  useEffect(() => {
    applyThemeColor(background);
  }, [background]);

  return (
    <div className={styles.shell} data-background={background} data-bottom-nav={showBottomNav || undefined}>
      {nav && <TopBar state={nav} teamId={teamId} />}
      <main data-testid="content-column" className={background === 'video' ? styles.wide : styles.column}>
        <Outlet />
      </main>
      {nav && showBottomNav && <BottomNav state={nav} teamId={teamId} />}
    </div>
  );
}
