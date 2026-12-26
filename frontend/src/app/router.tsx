import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import {
  createRootRouteWithContext,
  createRoute,
  createRouter,
  lazyRouteComponent,
  notFound,
  Outlet,
  redirect,
  type RouterHistory,
} from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { LoginScreen } from '../account/LoginScreen';
import { WelcomeScreen } from '../account/WelcomeScreen';
import { createQueryClient } from '../api/queryClient';
import { connectAppLogin, takeLaunchArrival } from '../auth/appLogin';
import { loginHref, sanitizeRedirect } from '../auth/redirect';
import { onSessionEnd, startSession, useSession } from '../auth/session';
import { NotificationScreen } from '../notification/NotificationScreen';
import { HomeScreen } from '../home/HomeScreen';
import { NotFound } from '../screens/NotFound';
import { myTeamsQuery, resolveTeamId } from '../team/currentTeam';
import { PerformanceCreateScreen } from '../performance/PerformanceCreateScreen';
import { PerformanceDetailLayout } from '../performance/PerformanceDetailLayout';
import { PerformanceListScreen } from '../performance/PerformanceListScreen';
import { MembersAddScreen } from '../performance/MembersAddScreen';
import { MembersTab } from '../performance/MembersTab';
import { resetUploads } from '../performance/uploadStore';
import { SongsTab } from '../performance/SongsTab';
import { VideosTab } from '../performance/VideosTab';
import { VideoDetailScreen } from '../performance/VideoDetailScreen';
import { VideoEditScreen } from '../performance/VideoEditScreen';
import { VideoUploadScreen } from '../performance/VideoUploadScreen';
import { VideoViewsScreen } from '../performance/VideoViewsScreen';
import { InviteScreen } from '../team/InviteScreen';
import { NoTeamScreen } from '../team/NoTeamScreen';
import { RoomDetailScreen } from '../room/RoomDetailScreen';
import { RoomCreateScreen, RoomEditScreen } from '../room/RoomFormScreens';
import { RoomListScreen } from '../room/RoomListScreen';
import { ScheduleCreateScreen } from '../schedule/ScheduleCreateScreen';
import { ScheduleDetailScreen } from '../schedule/ScheduleDetailScreen';
import { ScheduleEditScreen } from '../schedule/ScheduleEditScreen';
import { ScheduleParticipantsScreen } from '../schedule/ScheduleParticipantsScreen';
import { ScheduleListScreen } from '../schedule/ScheduleListScreen';
import { TeamCreateScreen } from '../team/TeamCreateScreen';
import { TeamTabScreen } from '../team/TeamTabScreen';
import { connectAppVersion } from '../platform/appVersion';
import { Toaster } from '../ui/toast';
import { AppShell } from './AppShell';
import { connectBackButton } from './backButton';
import { UpdateGate } from './UpdateRequired';

// 1차 화면 주소. 원본은 각 spec 화면 섹션의 "화면 흐름"이다.
// 팀 안의 화면은 모두 /teams/{teamId}/... 이고, 주소가 지금 팀을 정한다(02_TeamSpace_spec.md "지금 팀").

interface RouterContext {
  queryClient: QueryClient;
  /** 로그인을 요구할지. 실제 앱(main.tsx)은 항상 켠다. 화면 주소와 껍데기만 보는 테스트에서 끈다 */
  requireLogin: boolean;
}

const rootRoute = createRootRouteWithContext<RouterContext>()({
  component: AppShell,
  // 로그인 화면 말고는 모두 로그인을 요구한다(12_Account_spec.md "로그인 상태 (화면 쪽 규칙)").
  // 앱을 열 때의 갱신이 끝날 때까지는 아무 화면도 그리지 않는다(빈 바탕).
  beforeLoad: async ({ context, location }) => {
    if (!context.requireLogin) return;
    // 부품 확인 화면은 백엔드 없이 열 수 있게 로그인을 요구하지 않는다(운영 빌드에는 이 화면이 없다)
    if (__COMPONENT_GALLERY__ && location.pathname.startsWith('/dev/')) return;
    await startSession();
    // 앱이 로그인 결과로 켜졌으면 도착할 화면(실패하면 로그인 화면)으로 보낸다
    if (__NATIVE_APP__) {
      const href = takeLaunchArrival();
      if (href !== null) throw redirect({ href, replace: true });
    }
    const { status } = useSession.getState();
    // 갱신을 확인하지 못했으면(5xx, 연결 실패) 로그인 화면으로 보내지 않는다. 껍데기가 "불러오지 못했어요"를 보여 준다
    if (status === 'unavailable') return;
    const signedIn = status === 'authenticated';
    if (location.pathname === '/login') {
      if (signedIn) {
        const next = (location.search as Record<string, unknown>).next;
        throw redirect({ href: sanitizeRedirect(next), replace: true });
      }
      return;
    }
    if (!signedIn) throw redirect({ href: loginHref({ next: location.pathname }), replace: true });
  },
});

// 팀 밖의 화면
const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/login',
  component: LoginScreen,
  staticData: { background: 'white' },
});
const welcomeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/welcome',
  component: WelcomeScreen,
  staticData: { background: 'white' },
});
const inviteRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/invite/$code',
  component: InviteScreen,
  staticData: { background: 'white' },
});
const homeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: HomeScreen,
  staticData: { background: 'gray' },
});
const notificationsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/notifications',
  component: NotificationScreen,
  staticData: { background: 'gray' },
});
const noTeamRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/teams',
  // 팀이 있는 사람이 이 주소로 오면 기억해 둔 팀의 팀 탭으로 보낸다(02_TeamSpace_spec.md "팀이 없을 때")
  beforeLoad: async ({ context }) => {
    const { status, accountId } = useSession.getState();
    if (!context.requireLogin || status !== 'authenticated') return;
    const teams = await context.queryClient.ensureQueryData(myTeamsQuery).catch(() => undefined);
    if (!teams) return;
    const teamId = resolveTeamId({ pathTeamId: null, accountId, teams });
    if (teamId !== null) throw redirect({ to: '/teams/$teamId', params: { teamId: String(teamId) }, replace: true });
  },
  component: NoTeamScreen,
  staticData: { background: 'gray' },
});
const teamNewRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/teams/new',
  component: TeamCreateScreen,
  staticData: { background: 'white' },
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

const performanceDetailLayout = createRoute({
  getParentRoute: () => teamRoute,
  id: 'performance-detail',
  component: PerformanceDetailLayout,
});

const teamChildren = [
  createRoute({
    getParentRoute: () => teamRoute,
    path: '/',
    component: TeamTabScreen,
    staticData: { background: 'gray' },
  }),

  // 06_Performance_spec.md, 08_PracticeVideo_spec.md
  createRoute({
    getParentRoute: () => teamRoute,
    path: 'performances',
    component: PerformanceListScreen,
    staticData: { background: 'gray' },
  }),
  createRoute({
    getParentRoute: () => teamRoute,
    path: 'performances/new',
    component: PerformanceCreateScreen,
    staticData: { background: 'white' },
  }),
  createRoute({
    getParentRoute: () => teamRoute,
    path: 'performances/$performanceId',
    // 처음 열면 영상 탭이다
    beforeLoad: ({ params }) => {
      throw redirect({ to: '/teams/$teamId/performances/$performanceId/videos', params, replace: true });
    },
  }),
  // 공연 상세: 상단 바와 탭을 가진 틀 하나에 영상, 곡, 명단 탭 화면이 들어간다(탭을 옮겨도 상단 바가 다시 그려지지 않는다)
  performanceDetailLayout.addChildren([
    createRoute({
      getParentRoute: () => performanceDetailLayout,
      path: 'performances/$performanceId/videos',
      component: VideosTab,
      staticData: { background: 'gray' },
    }),
    createRoute({
      getParentRoute: () => performanceDetailLayout,
      path: 'performances/$performanceId/songs',
      component: SongsTab,
      staticData: { background: 'gray' },
    }),
    createRoute({
      getParentRoute: () => performanceDetailLayout,
      path: 'performances/$performanceId/members',
      component: MembersTab,
      staticData: { background: 'gray' },
    }),
  ]),
  createRoute({
    getParentRoute: () => teamRoute,
    path: 'performances/$performanceId/videos/new',
    component: VideoUploadScreen,
    staticData: { background: 'white' },
  }),
  createRoute({
    getParentRoute: () => teamRoute,
    path: 'performances/$performanceId/members/add',
    component: MembersAddScreen,
    staticData: { background: 'white' },
  }),
  createRoute({
    getParentRoute: () => teamRoute,
    path: 'videos/$videoId',
    component: VideoDetailScreen,
    staticData: { background: 'video' },
  }),
  createRoute({
    getParentRoute: () => teamRoute,
    path: 'videos/$videoId/edit',
    component: VideoEditScreen,
    staticData: { background: 'white' },
  }),
  createRoute({
    getParentRoute: () => teamRoute,
    path: 'videos/$videoId/views',
    component: VideoViewsScreen,
    staticData: { background: 'gray' },
  }),

  // 03_Schedule_spec.md
  createRoute({
    getParentRoute: () => teamRoute,
    path: 'schedules',
    component: ScheduleListScreen,
    staticData: { background: 'gray' },
  }),
  createRoute({
    getParentRoute: () => teamRoute,
    path: 'schedules/new',
    component: ScheduleCreateScreen,
    staticData: { background: 'white' },
  }),
  createRoute({
    getParentRoute: () => teamRoute,
    path: 'schedules/$scheduleId',
    component: ScheduleDetailScreen,
    staticData: { background: 'gray' },
  }),
  createRoute({
    getParentRoute: () => teamRoute,
    path: 'schedules/$scheduleId/edit',
    component: ScheduleEditScreen,
    staticData: { background: 'white' },
  }),
  createRoute({
    getParentRoute: () => teamRoute,
    path: 'schedules/$scheduleId/participants',
    component: ScheduleParticipantsScreen,
    staticData: { background: 'gray' },
  }),
  createRoute({
    getParentRoute: () => teamRoute,
    path: 'practice-rooms',
    component: RoomListScreen,
    staticData: { background: 'gray' },
  }),
  createRoute({
    getParentRoute: () => teamRoute,
    path: 'practice-rooms/new',
    component: RoomCreateScreen,
    staticData: { background: 'white' },
  }),
  createRoute({
    getParentRoute: () => teamRoute,
    path: 'practice-rooms/$roomId',
    component: RoomDetailScreen,
    staticData: { background: 'gray' },
  }),
  createRoute({
    getParentRoute: () => teamRoute,
    path: 'practice-rooms/$roomId/edit',
    component: RoomEditScreen,
    staticData: { background: 'white' },
  }),
] as const;

// 부품 확인 화면. 개발 서버와 브라우저 테스트 빌드에만 넣는다(src/dev/gallery.ts)
const devRoutes = __COMPONENT_GALLERY__
  ? [
      createRoute({
        getParentRoute: () => rootRoute,
        path: '/dev/components/$',
        component: lazyRouteComponent(() => import('../dev/ComponentGallery'), 'ComponentGallery'),
        staticData: { background: 'white' as const },
      }),
    ]
  : [];

const routeTree = rootRoute.addChildren([
  loginRoute,
  welcomeRoute,
  inviteRoute,
  homeRoute,
  notificationsRoute,
  noTeamRoute,
  teamNewRoute,
  teamRoute.addChildren(teamChildren),
  ...devRoutes,
]);

interface AppRouterOptions {
  requireLogin?: boolean;
  queryClient?: QueryClient;
}

export function createAppRouter(history?: RouterHistory, options: AppRouterOptions = {}) {
  const queryClient = options.queryClient ?? createQueryClient();
  const requireLogin = options.requireLogin ?? false;

  const router = createRouter({
    routeTree,
    history,
    context: { queryClient, requireLogin },
    defaultNotFoundComponent: NotFound,
    notFoundMode: 'root',
    scrollRestoration: true,
    Wrap: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>
        {__NATIVE_APP__ && requireLogin ? (
          <UpdateGate>
            {children}
            <Toaster />
          </UpdateGate>
        ) : (
          <>
            {children}
            <Toaster />
          </>
        )}
      </QueryClientProvider>
    ),
  });

  if (__NATIVE_APP__ && requireLogin) {
    connectAppVersion();
    connectBackButton(router);
    // 앱 로그인은 페이지 이동 없이 끝나 여기서 화면을 옮긴다
    connectAppLogin((href) => void router.navigate({ href, replace: true, ignoreBlocker: true }));
  }

  if (requireLogin) {
    // 로그인이 끝나면(로그아웃, 만료) 화면이 들고 있던 서버 데이터를 비우고 로그인 화면으로 보낸다(12_Account_spec.md "내 정보")
    onSessionEnd((reason) => {
      queryClient.clear();
      // 올리던 영상도 멈춘다(같은 기기의 다음 사람에게 남지 않게)
      resetUploads();
      const here = router.state.location.pathname;
      const href = reason === 'expired' ? loginHref({ reason: 'expired', next: here }) : loginHref({});
      // 입력 중이던 화면의 "쓰던 내용을 버릴까요?"에 막히지 않게 한다
      void router.navigate({ href, replace: true, ignoreBlocker: true });
    });
  }

  return router;
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}
