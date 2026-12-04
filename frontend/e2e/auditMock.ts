// 화면 점검(audit.spec.ts)이 쓰는 가짜 서버. 응답 모양은 각 기능 spec의 API 명세 예시를 따른다.
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';

const landscape = readFileSync(new URL('./assets/landscape.webm', import.meta.url));

function b64(v: object) {
  return Buffer.from(JSON.stringify(v)).toString('base64url');
}
/** 테스트에서만 만드는 접근 토큰. 서명은 가짜다 */
export function token(id = 42) {
  const now = Math.floor(Date.now() / 1000);
  return [b64({ alg: 'HS256', typ: 'JWT' }), b64({ sub: String(id), iat: now, exp: now + 1800 }), 'sig'].join('.');
}
const iso = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();

export type Mode = 'authed' | 'anon' | 'noTeam' | 'member';

/** 화면 점검용 가짜 서버. 백엔드 없이 모든 화면이 데이터를 받게 한다(실제 카카오 로그인이나 운영 코드의 테스트용 API는 쓰지 않는다) */
export async function mock(page: Page, mode: Mode = 'authed') {
  const role = mode === 'member' ? 'MEMBER' : 'LEADER';
  const room = {
    id: 3,
    teamId: 7,
    name: '합정 A룸',
    address: '서울 마포구 양화로 100',
    password: '1234*',
    rentalFee: 15000,
    memo: '정수기 있음',
    createdAt: iso(-200),
    updatedAt: iso(-100),
  };
  const sched = (patch = {}) => ({
    id: 12,
    teamId: 7,
    type: 'PRACTICE',
    title: '정기 연습',
    startAt: iso(30),
    durationMinutes: 120,
    endAt: iso(32),
    status: 'UPCOMING',
    practiceRoom: {
      id: 3,
      name: '합정 A룸',
      address: room.address,
      password: '1234*',
      rentalFee: 15000,
      memo: '정수기 있음',
      deleted: false,
    },
    memo: '물 챙기기',
    votingEnabled: true,
    voteDeadline: iso(5),
    votingClosed: false,
    capacity: 8,
    confirmedCount: 5,
    requiredCount: 2,
    myStatus: 'OPTIONAL',
    myVote: null,
    createdAt: iso(-100),
    updatedAt: iso(-100),
    ...patch,
  });
  const video = (id: number, patch = {}) => ({
    id,
    songId: 13,
    songName: 'Supernova',
    title: `Supernova 후렴 정면 ${id}`,
    uploaderAccountId: 50,
    uploaderName: '김서연',
    status: 'READY',
    uploadedAt: iso(-id),
    playCount: 14,
    mine: false,
    viewedByMe: false,
    ...patch,
  });
  const members = [
    { accountId: 42, name: '박준하', generation: 24, role: 'LEADER' },
    { accountId: 50, name: '김서연', generation: 23, role: 'MEMBER' },
    { accountId: 51, name: '이도윤', generation: null, role: 'MEMBER' },
  ];
  const notif = (seq: number, type: string, extra = {}) => ({
    id: 900 + seq,
    seq,
    type,
    team: { id: 7, name: '블랙홀' },
    actor: { accountId: 50, name: '김서연' },
    target: { type: 'SCHEDULE', id: 12, name: '정기 연습', deleted: false },
    detail: null,
    createdAt: iso(-seq),
    ...extra,
  });

  await page.route('**/media/*.webm', (r) => r.fulfill({ status: 200, contentType: 'video/webm', body: landscape }));
  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const p = url.pathname;
    const m = req.method();
    const json = (body: unknown, status = 200) => route.fulfill({ status, json: body });
    const none = (status = 204) => route.fulfill({ status });
    if (p === '/api/auth/refresh') {
      return mode === 'anon' ? json({ code: 'UNAUTHENTICATED' }, 401) : json({ accessToken: token(), expiresIn: 1800 });
    }
    if (mode === 'anon') return json({ code: 'UNAUTHENTICATED' }, 401);
    if (p === '/api/me') return json({ id: 42, name: '박준하' });
    if (p === '/api/teams' && m === 'GET')
      return json(mode === 'noTeam' ? [] : [{ id: 7, name: '블랙홀', myRole: role }]);
    if (p === '/api/join-requests/me') return json([]);
    if (p === '/api/home')
      return json({
        nextSchedule: {
          teamId: 7,
          teamName: '블랙홀',
          scheduleId: 12,
          title: '정기 연습',
          startAt: iso(30),
          endAt: iso(32),
          practiceRoomName: '합정 A룸',
          myStatus: 'OPTIONAL',
          myVote: 'YES',
        },
        pendingVotes: [
          { teamId: 7, teamName: '블랙홀', scheduleId: 15, title: '주말 연습', voteDeadline: iso(5) },
          {
            teamId: 7,
            teamName: '블랙홀',
            scheduleId: 16,
            title: '리허설 아주 긴 이름의 일정 제목이 두 줄 이상으로 넘어가는 경우',
            voteDeadline: iso(30),
          },
        ],
        unwatchedVideos: [
          {
            teamId: 7,
            teamName: '블랙홀',
            performanceId: 3,
            performanceName: '정기 공연',
            videoId: 31,
            title: '1절 동선',
            songName: 'Hype Boy',
            uploadedAt: iso(-1),
          },
          {
            teamId: 7,
            teamName: '블랙홀',
            performanceId: 3,
            performanceName: '정기 공연',
            videoId: 32,
            title: '후렴 정면',
            songName: 'Supernova',
            uploadedAt: iso(-30),
          },
        ],
      });
    if (p === '/api/notifications/stream')
      return route.fulfill({ status: 200, contentType: 'text/event-stream', body: 'retry: 600000\n\n' });
    if (p === '/api/notifications/unseen') return json({ hasNew: true });
    if (p === '/api/notifications/opened') return none();
    if (p === '/api/notifications' && m === 'GET')
      return json({
        items: [
          notif(43, 'SCHEDULE_UPDATED'),
          notif(42, 'TEAM_JOIN_APPROVED', { target: { type: 'TEAM', id: 7, name: '블랙홀', deleted: false } }),
          notif(41, 'SCHEDULE_PARTICIPANT_STATUS_CHANGED', { detail: { status: 'REQUIRED' } }),
          notif(40, 'SCHEDULE_CREATED', { createdAt: iso(-40) }),
        ],
        nextCursor: null,
      });
    if (p.startsWith('/api/notifications') && m === 'DELETE') return none();
    if (p.startsWith('/api/invites/') && p.endsWith('/join-requests'))
      return json({ requestId: 31, teamId: 7, teamName: '블랙홀', status: 'PENDING', requestedAt: iso(0) }, 201);
    if (p.startsWith('/api/invites/'))
      return json({
        teamId: 9,
        teamName: '브레이킹 크루',
        leaderName: '박준하',
        description: '매주 화목 연습해요',
        myStatus: 'NONE',
        myRequestId: null,
      });
    if (p === '/api/teams/7')
      return json({
        id: 7,
        name: '블랙홀',
        description: '매주 화목 연습하는 힙합 팀입니다',
        leaderName: '박준하',
        myRole: role,
      });
    if (p === '/api/teams/7/members') return json(members);
    if (p === '/api/teams/7/members/me') return json(members[0]);
    if (p === '/api/teams/7/join-requests')
      return role === 'LEADER'
        ? json([{ requestId: 31, accountId: 51, name: '김지수', generation: 25, requestedAt: iso(-3) }])
        : json({ code: 'NOT_TEAM_LEADER' }, 403);
    if (p === '/api/teams/7/invite-code') return json({ inviteCode: 'q1w2e3r4t5y6u7i8o9p0as' });
    if (p === '/api/teams/7/performances' && m === 'GET')
      return json([
        { id: 3, name: '2026 정기공연', description: '12월 20일 학생회관', myRole: 'DIRECTOR' },
        { id: 4, name: '쇼케이스', description: null, myRole: 'MEMBER' },
      ]);
    if (p === '/api/performances/3')
      return json({ id: 3, teamId: 7, name: '2026 정기공연', description: '12월 20일 학생회관', myRole: 'DIRECTOR' });
    if (p === '/api/performances/3/members')
      return json([
        { accountId: 42, name: '박준하', generation: 24, role: 'DIRECTOR' },
        { accountId: 50, name: '김서연', generation: 23, role: 'DIRECTOR' },
        { accountId: 60, name: '정하늘', generation: 25, role: 'MEMBER' },
      ]);
    if (p === '/api/performances/3/songs')
      return json([
        {
          id: 12,
          performanceId: 3,
          name: 'Hype Boy (Remix)',
          directorAccountId: 42,
          directorName: '박준하',
          mine: true,
        },
        { id: 13, performanceId: 3, name: 'Supernova', directorAccountId: 50, directorName: '김서연', mine: false },
      ]);
    if (p === '/api/performances/3/practice-videos' && m === 'GET')
      return json({
        items: [
          video(31),
          video(30, { viewedByMe: true }),
          video(29, { mine: true, viewedByMe: null, uploaderAccountId: 42, uploaderName: '박준하' }),
          video(28, { status: 'UPLOADING', mine: true, viewedByMe: null }),
        ],
        nextCursor: null,
      });
    if (p === '/api/practice-videos/31')
      return json({
        ...video(31),
        performanceId: 3,
        description: '0:40부터 대형 이동',
        playback: { url: `http://localhost:4173/media/landscape.webm`, expiresAt: '2099-01-01T00:00:00Z' },
      });
    if (p === '/api/practice-videos/29')
      return json({
        ...video(29, { mine: true, viewedByMe: null, uploaderAccountId: 42, uploaderName: '박준하' }),
        performanceId: 3,
        description: null,
        playback: { url: `http://localhost:4173/media/landscape.webm`, expiresAt: '2099-01-01T00:00:00Z' },
      });
    if ((p === '/api/practice-videos/31/threads' || p === '/api/practice-videos/29/threads') && m === 'GET')
      return json([
        {
          id: 501,
          positionSeconds: 42,
          createdAt: iso(-5),
          comments: [
            {
              id: 9001,
              authorAccountId: 51,
              authorName: '김지수',
              content: '여기 팔 각도가 어떻게 돼요?',
              createdAt: iso(-5),
              mine: false,
            },
            {
              id: 9002,
              authorAccountId: 42,
              authorName: '박준하',
              content: '45도로 들어요 🙆',
              createdAt: iso(-4),
              mine: true,
            },
          ],
        },
        {
          id: 502,
          positionSeconds: 95,
          createdAt: iso(-3),
          comments: [
            {
              id: 9003,
              authorAccountId: 50,
              authorName: '김서연',
              content: '이 구간 박자가 늦는 것 같아요',
              createdAt: iso(-3),
              mine: false,
            },
          ],
        },
      ]);
    if (/^\/api\/practice-videos\/\d+\/views\/me$/.test(p) || /\/plays$/.test(p)) return none();
    if (/^\/api\/practice-videos\/\d+\/views$/.test(p))
      return json({
        targetCount: 4,
        viewedCount: 3,
        viewed: [
          { accountId: 51, name: '김지수', generation: 25, viewedAt: iso(-5) },
          { accountId: 52, name: '최민수', generation: null, viewedAt: iso(-4) },
          { accountId: 53, name: '한유진', generation: 24, viewedAt: iso(-2) },
        ],
        notViewed: [{ accountId: 60, name: '이서연', generation: 26 }],
      });
    if (p === '/api/teams/7/schedules' && m === 'GET') {
      const status = url.searchParams.get('status') ?? 'UPCOMING';
      const item = (id: number, patch = {}) => ({
        id,
        title: '정기 연습',
        startAt: iso(30 + id),
        endAt: iso(32 + id),
        practiceRoomName: '합정 A룸',
        votingEnabled: true,
        voteDeadline: iso(5),
        capacity: 8,
        confirmedCount: 5,
        myStatus: 'OPTIONAL',
        myVote: null,
        ...patch,
      });
      const items =
        status === 'DONE'
          ? [
              item(8, {
                startAt: iso(-50),
                endAt: iso(-48),
                votingEnabled: false,
                myStatus: 'REQUIRED',
                capacity: null,
              }),
            ]
          : [
              item(12),
              item(13, { myVote: 'YES', title: '주말 연습' }),
              item(14, {
                votingEnabled: false,
                myStatus: 'REQUIRED',
                voteDeadline: null,
                capacity: null,
                practiceRoomName: null,
              }),
            ];
      return json({ items, page: 0, size: 20, totalCount: items.length });
    }
    if (p === '/api/schedules/12') return json(sched());
    if (p === '/api/schedules/12/participants')
      return json([
        { accountId: 42, name: '박준하', generation: 24, status: 'REQUIRED', vote: null },
        { accountId: 50, name: '김서연', generation: 23, status: 'OPTIONAL', vote: 'YES' },
        { accountId: 51, name: '이도윤', generation: null, status: 'OPTIONAL', vote: null },
        { accountId: 52, name: '정하늘', generation: 25, status: 'OPTIONAL', vote: 'NO' },
      ]);
    if (p === '/api/schedules/12/votes')
      return route.fulfill({
        status: 202,
        json: { requestId: 901, status: 'PENDING' },
        headers: { Location: '/api/vote-requests/901' },
      });
    if (p === '/api/vote-requests/901')
      return json({
        requestId: 901,
        scheduleId: 12,
        choice: 'YES',
        status: 'CONFIRMED',
        reason: null,
        arrivedAt: iso(0),
        processedAt: iso(0),
      });
    if (p === '/api/teams/7/practice-rooms' && m === 'GET')
      return json([
        { id: 3, name: '합정 A룸', address: room.address, rentalFee: 15000 },
        { id: 4, name: '신촌 B룸', address: null, rentalFee: null },
      ]);
    if (p === '/api/practice-rooms/3') return json(room);
    if (/^\/api\/practice-videos\/\d+\/threads$/.test(p) && m === 'POST') {
      const body = JSON.parse(req.postData() ?? '{}');
      return json(
        {
          id: 600,
          positionSeconds: body.positionSeconds,
          createdAt: iso(0),
          comments: [
            {
              id: 9100,
              authorAccountId: 42,
              authorName: '박준하',
              content: body.content,
              createdAt: iso(0),
              mine: true,
            },
          ],
        },
        201,
      );
    }
    if (/^\/api\/practice-video-threads\/\d+\/comments$/.test(p) && m === 'POST') {
      const body = JSON.parse(req.postData() ?? '{}');
      return json(
        { id: 9101, authorAccountId: 42, authorName: '박준하', content: body.content, createdAt: iso(0), mine: true },
        201,
      );
    }
    if (p === '/api/teams/7/schedules' && m === 'POST')
      return route.fulfill({
        status: 201,
        json: sched({ id: 77, title: JSON.parse(req.postData() ?? '{}').title }),
        headers: { Location: '/api/schedules/77' },
      });
    if (p === '/api/schedules/77') return json(sched({ id: 77, title: '새 연습' }));
    if (p === '/api/teams/7/practice-rooms' && m === 'POST')
      return route.fulfill({ status: 201, json: room, headers: { Location: '/api/practice-rooms/3' } });
    return json({ code: 'UNMOCKED' }, 404);
  });
}
