import { http, HttpResponse } from 'msw';
import { server } from './server';

// 첫 화면 테스트에서 쓰는 API 흉내(01_Home_spec.md "API 명세"의 GET /api/home)
// 기준 시각은 한국 시간 11월 27일(금) 14:00(2026-11-27T05:00:00Z)이다

export interface HomeNextSchedule {
  teamId: number;
  teamName: string;
  scheduleId: number;
  title: string;
  startAt: string;
  endAt: string;
  practiceRoomName: string | null;
  myStatus: 'REQUIRED' | 'OPTIONAL';
  myVote: 'YES' | null;
}

export interface HomePendingVote {
  teamId: number;
  teamName: string;
  scheduleId: number;
  title: string;
  voteDeadline: string;
}

export interface HomeUnwatchedVideo {
  teamId: number;
  teamName: string;
  performanceId: number;
  performanceName: string;
  videoId: number;
  title: string;
  songName: string;
  uploadedAt: string;
}

export interface HomeData {
  nextSchedule: HomeNextSchedule | null;
  pendingVotes: HomePendingVote[];
  unwatchedVideos: HomeUnwatchedVideo[];
}

/** 다음 일정: 11월 28일(토) 오후 7:00 ~ 9:00, 선택 참여자로 참여에 투표함 */
export const NEXT_SCHEDULE: HomeNextSchedule = {
  teamId: 7,
  teamName: '블랙홀',
  scheduleId: 12,
  title: '정기 연습',
  startAt: '2026-11-28T10:00:00Z',
  endAt: '2026-11-28T12:00:00Z',
  practiceRoomName: '합정 A룸',
  myStatus: 'OPTIONAL',
  myVote: 'YES',
};

/** 참여 투표: 5시간 뒤 마감(24시간 안), 11월 29일(일) 오후 3:40 마감(24시간 넘게 남음) */
export const PENDING_VOTES: HomePendingVote[] = [
  { teamId: 7, teamName: '블랙홀', scheduleId: 15, title: '주말 연습', voteDeadline: '2026-11-27T10:00:00Z' },
  { teamId: 9, teamName: '브레이킹 크루', scheduleId: 21, title: '리허설', voteDeadline: '2026-11-29T06:40:00Z' },
];

/** 보지 않은 영상: 1시간 전, 어제 */
export const UNWATCHED_VIDEOS: HomeUnwatchedVideo[] = [
  {
    teamId: 7,
    teamName: '블랙홀',
    performanceId: 3,
    performanceName: '정기 공연',
    videoId: 31,
    title: '1절 동선',
    songName: 'Hype Boy',
    uploadedAt: '2026-11-27T04:00:00Z',
  },
  {
    teamId: 9,
    teamName: '브레이킹 크루',
    performanceId: 5,
    performanceName: '가을 공연',
    videoId: 40,
    title: '후렴 정면',
    songName: 'Supernova',
    uploadedAt: '2026-11-26T05:00:00Z',
  },
];

export const HOME: HomeData = {
  nextSchedule: NEXT_SCHEDULE,
  pendingVotes: PENDING_VOTES,
  unwatchedVideos: UNWATCHED_VIDEOS,
};

export interface HomeServerOptions {
  home?: HomeData | (() => HomeData);
  /** 응답을 직접 정한다(오류나 지연) */
  response?: () => Response | Promise<Response>;
}

/** 첫 화면 가짜 서버. calls는 GET /api/home을 부른 횟수 */
export function homeServer(options: HomeServerOptions = {}) {
  const state = { calls: 0 };
  server.use(
    http.get('/api/home', () => {
      state.calls += 1;
      if (options.response) return options.response();
      const home = typeof options.home === 'function' ? options.home() : (options.home ?? HOME);
      return HttpResponse.json(home);
    }),
  );
  return state;
}
