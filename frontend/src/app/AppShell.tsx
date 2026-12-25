import { NotificationLive } from '../notification/NotificationLive';
import { useQuery } from '@tanstack/react-query';
import { Outlet, useLocation, useMatches } from '@tanstack/react-router';
import { useEffect } from 'react';
import { useSession } from '../auth/session';
import { myTeamsQuery, rememberTeam, resolveTeamId, type MyTeam } from '../team/currentTeam';
import styles from './AppShell.module.css';
import { BottomNav } from './BottomNav';
import { navStateOf, teamIdFromPath } from './navigation';
import { OfflineBanner } from './OfflineBanner';
import { SessionUnavailable } from './SessionUnavailable';
import { TeamBar } from './TeamBar';
import { applyThemeColor } from './screen';
import { TopBar } from './TopBar';

/** 모든 화면을 감싸는 껍데기: 화면 바탕, 내비게이션, 내용 열 */
export function AppShell() {
  const status = useSession((state) => state.status);
  const pathname = useLocation({ select: (location) => location.pathname });
  // 앱을 열 때 갱신을 확인하지 못했으면 화면 대신 "불러오지 못했어요"를 보여 준다. 로그인 화면은 그대로 보여 준다
  if (status === 'unavailable' && pathname !== '/login') return <UnavailableShell />;
  // 팀 목록은 로그인한 동안에만 조회한다. 로그아웃 뒤 비운 서버 데이터가 다시 생기지 않게 조회하는 부분을 따로 둔다
  return status === 'authenticated' ? <ShellWithTeams /> : <ShellView teams={undefined} />;
}

function UnavailableShell() {
  useEffect(() => {
    applyThemeColor('white');
  }, []);
  return (
    <div className={styles.shell} data-background="white">
      <OfflineBanner />
      <main data-testid="content-column" className={styles.column}>
        <SessionUnavailable />
      </main>
    </div>
  );
}

function ShellWithTeams() {
  const { data: teams } = useQuery(myTeamsQuery);
  return (
    <>
      <NotificationLive />
      <ShellView teams={teams} />
    </>
  );
}

function ShellView({ teams }: { teams: MyTeam[] | undefined }) {
  const pathname = useLocation({ select: (location) => location.pathname });
  const background = useMatches({ select: (matches) => matches.at(-1)?.staticData.background }) ?? 'white';
  const accountId = useSession((state) => state.accountId);

  const nav = navStateOf(pathname);
  // 지금 팀: 주소에 팀이 있으면 그 팀, 없으면(홈, 알림함) 기억해 둔 팀(02_TeamSpace_spec.md "지금 팀")
  const pathTeamId = teamIdFromPath(pathname);
  const teamId = resolveTeamId({ pathTeamId, accountId, teams });
  const teamName = teams?.find((team) => team.id === teamId)?.name ?? null;
  const showBottomNav = nav?.topLevel ?? false;
  // 휴대폰의 상단 바(팀 바꾸기)는 팀이 정해진 최상위 화면(공연, 일정, 팀)에만 둔다. 홈과 알림함은 모든 팀을 모아 보여 준다
  const showTeamBar =
    nav !== null &&
    nav.topLevel &&
    pathTeamId !== null &&
    (nav.section === 'performances' || nav.section === 'schedules' || nav.section === 'team');

  useEffect(() => {
    applyThemeColor(background);
  }, [background]);

  // 마지막으로 들어간 팀을 이 기기에 계정마다 기억한다
  useEffect(() => {
    if (accountId !== null && pathTeamId !== null) rememberTeam(accountId, pathTeamId);
  }, [accountId, pathTeamId]);

  return (
    <div
      className={styles.shell}
      data-background={background}
      data-bottom-nav={showBottomNav || undefined}
      data-team-bar={showTeamBar || undefined}
    >
      {nav && <TopBar state={nav} teamId={teamId} teamName={teamName} teams={teams} />}
      {showTeamBar && <TeamBar teams={teams} teamId={teamId} teamName={teamName} section={nav.section} />}
      <OfflineBanner />
      <main data-testid="content-column" className={background === 'video' ? styles.wide : styles.column}>
        <Outlet />
      </main>
      {nav && showBottomNav && <BottomNav state={nav} teamId={teamId} />}
    </div>
  );
}
