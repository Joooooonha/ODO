import {
  createRootRoute,
  createRoute,
  createRouter,
  notFound,
  Outlet,
  redirect,
  type RouterHistory,
} from '@tanstack/react-router';
import { NotFound } from '../screens/NotFound';
import { Placeholder } from '../screens/Placeholder';
import { AppShell } from './AppShell';
import type { ScreenBackground } from './screen';

// 1차 화면 주소. 원본은 각 spec 화면 섹션의 "화면 흐름"이다.
// 팀 안의 화면은 모두 /teams/{teamId}/... 이고, 주소가 지금 팀을 정한다(02_TeamSpace_spec.md "지금 팀").

const rootRoute = createRootRoute({ component: AppShell });

function screen(id: string, title: string, background: ScreenBackground) {
  return {
    component: () => <Placeholder id={id} title={title} />,
    staticData: { background },
  };
}

// 팀 밖의 화면
const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/login',
  ...screen('login', '로그인', 'white'),
});
const welcomeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/welcome',
  ...screen('welcome', '이름 확인', 'white'),
});
const inviteRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/invite/$code',
  ...screen('invite', '초대 확인', 'white'),
});
const homeRoute = createRoute({ getParentRoute: () => rootRoute, path: '/', ...screen('home', '홈', 'gray') });
const notificationsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/notifications',
  ...screen('notifications', '알림', 'gray'),
});
const noTeamRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/teams',
  ...screen('no-team', '팀', 'gray'),
});
const teamNewRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/teams/new',
  ...screen('team-new', '팀 만들기', 'white'),
});

// 팀 안의 화면
const teamRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/teams/$teamId',
  beforeLoad: ({ params }) => {
    if (!/^\d+$/.test(params.teamId)) throw notFound();
  },
  component: Outlet,
});

function teamScreen<TPath extends string>(path: TPath, id: string, title: string, background: ScreenBackground) {
  return createRoute({ getParentRoute: () => teamRoute, path, ...screen(id, title, background) });
}

const teamChildren = [
  teamScreen('/', 'team', '팀', 'gray'),

  // 06_Performance_spec.md, 08_PracticeVideo_spec.md
  teamScreen('performances', 'performances', '공연', 'gray'),
  teamScreen('performances/new', 'performance-new', '공연 만들기', 'white'),
  createRoute({
    getParentRoute: () => teamRoute,
    path: 'performances/$performanceId',
    // 처음 열면 영상 탭이다
    beforeLoad: ({ params }) => {
      throw redirect({ to: '/teams/$teamId/performances/$performanceId/videos', params, replace: true });
    },
  }),
  teamScreen('performances/$performanceId/videos', 'performance-videos', '공연 상세: 영상', 'gray'),
  teamScreen('performances/$performanceId/videos/new', 'video-upload', '영상 올리기', 'white'),
  teamScreen('performances/$performanceId/songs', 'performance-songs', '공연 상세: 곡', 'gray'),
  teamScreen('performances/$performanceId/members', 'performance-members', '공연 상세: 명단', 'gray'),
  teamScreen('performances/$performanceId/members/add', 'performance-members-add', '명단에 추가', 'white'),
  teamScreen('videos/$videoId', 'video-detail', '영상 상세', 'video'),
  teamScreen('videos/$videoId/edit', 'video-edit', '영상 정보 수정', 'white'),
  teamScreen('videos/$videoId/views', 'video-views', '시청 현황', 'gray'),

  // 03_Schedule_spec.md
  teamScreen('schedules', 'schedules', '일정', 'gray'),
  teamScreen('schedules/new', 'schedule-new', '일정 만들기', 'white'),
  teamScreen('schedules/$scheduleId', 'schedule-detail', '일정 상세', 'gray'),
  teamScreen('schedules/$scheduleId/edit', 'schedule-edit', '일정 수정', 'white'),
  teamScreen('schedules/$scheduleId/participants', 'schedule-participants', '참여자', 'gray'),
  teamScreen('practice-rooms', 'practice-rooms', '연습실', 'gray'),
  teamScreen('practice-rooms/new', 'practice-room-new', '연습실 등록', 'white'),
  teamScreen('practice-rooms/$roomId', 'practice-room-detail', '연습실 상세', 'gray'),
  teamScreen('practice-rooms/$roomId/edit', 'practice-room-edit', '연습실 수정', 'white'),
] as const;

const routeTree = rootRoute.addChildren([
  loginRoute,
  welcomeRoute,
  inviteRoute,
  homeRoute,
  notificationsRoute,
  noTeamRoute,
  teamNewRoute,
  teamRoute.addChildren(teamChildren),
]);

export function createAppRouter(history?: RouterHistory) {
  return createRouter({
    routeTree,
    history,
    defaultNotFoundComponent: NotFound,
    notFoundMode: 'root',
    scrollRestoration: true,
  });
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}
