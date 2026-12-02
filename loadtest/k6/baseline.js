"use k6 = 2.3.0";
// S0 기준선. InternalDocs/Spec/13_LoadTest_spec.md의 "기준선 (S0)".
// 연결 대기와 잠금이 없는 조건에서 API별 가장 이상적인 응답 시간을 잰다. 가상 사용자 1명이 API를 하나씩 순서대로 부른다(겹치는 요청 없음).
// 먼저 예열(warmup)을 돌리고 그 결과는 scenario 태그로 뺀다. 본 측정(baseline)은 반복마다 비율 표의 API를 한 번씩 부른다.
// 계정은 마지막 팀의 팀장이다. 팀장은 팀원 API와 관리 API(일정 만들기와 수정, 영상 올리기)를 모두 부를 수 있다.

import { config, seconds } from './lib/config.js';
import { teams } from './lib/data.js';
import { ensureLoggedIn, newSession } from './lib/auth.js';
import { NAMES, json, request } from './lib/api.js';
import { manageSchedule, uploadVideo } from './lib/flows.js';

const warmupSeconds = seconds(config.baseline.warmup);

export const options = {
	scenarios: {
		warmup: { executor: 'constant-vus', vus: 1, duration: config.baseline.warmup, exec: 'run', gracefulStop: '30s' },
		baseline: {
			executor: 'per-vu-iterations', vus: 1, iterations: config.baseline.iterations,
			startTime: `${warmupSeconds + 30}s`, maxDuration: '6h', exec: 'run',
		},
	},
	thresholds: { checks: ['rate==1'], odo_login_failures: ['count==0'] },
	systemTags: ['status', 'method', 'name', 'scenario', 'expected_response', 'check', 'error_code'],
	tags: { role: 'baseline' },
};

const team = teams[teams.length - 1];
const leaderIndex = team.members.findIndex((member) => member.role === 'LEADER');
const leader = team.members[leaderIndex];
let session = null;

/** 비율 표의 API를 한 번씩 부른다. 순서는 화면을 쓰는 순서와 비슷하게 둔다. */
export function run() {
	if (!session) session = newSession(leader.accountId, leader.refreshToken);
	if (!ensureLoggedIn(session)) return;
	const performance = team.performances.find((p) => p.videos.length > 0);
	const videoId = performance.videos[0];
	const scheduleId = team.openSchedules[0];

	request(session, 'GET', NAMES.me, '/api/me');
	request(session, 'GET', NAMES.team, `/api/teams/${team.id}`);
	request(session, 'GET', NAMES.unseen, '/api/notifications/unseen');
	const page = json(request(session, 'GET', NAMES.notifications, '/api/notifications'));
	const latestSeq = page?.items?.length > 0 ? page.items[0].seq : 0;
	request(session, 'PUT', NAMES.opened, '/api/notifications/opened', { seq: latestSeq }, 204);
	request(session, 'GET', NAMES.schedules, `/api/teams/${team.id}/schedules`);
	request(session, 'GET', NAMES.schedule, `/api/schedules/${scheduleId}`);
	request(session, 'GET', NAMES.videos, `/api/performances/${performance.id}/practice-videos`);
	request(session, 'GET', NAMES.video, `/api/practice-videos/${videoId}`);
	request(session, 'PUT', NAMES.view, `/api/practice-videos/${videoId}/views/me`, undefined, 204);
	request(session, 'POST', NAMES.play, `/api/practice-videos/${videoId}/plays`, undefined, 204);
	request(session, 'GET', NAMES.threads, `/api/practice-videos/${videoId}/threads`);
	const thread = json(request(session, 'POST', NAMES.threads, `/api/practice-videos/${videoId}/threads`,
		{ positionSeconds: 10, content: '기준선 코멘트' }, 201));
	if (thread?.id) {
		request(session, 'POST', NAMES.reply, `/api/practice-video-threads/${thread.id}/comments`,
			{ content: '기준선 답글' }, 201);
	}
	const accepted = json(request(session, 'POST', NAMES.vote, `/api/schedules/${scheduleId}/votes`, { choice: 'YES' }, 202));
	if (accepted?.requestId) {
		request(session, 'GET', NAMES.voteResult, `/api/vote-requests/${accepted.requestId}`);
	}
	manageSchedule(session, team, { think: false });
	if (config.upload?.enabled) uploadVideo(session, team, { think: false });
}
