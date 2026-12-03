"use k6 = 2.3.0";
// S0 기준선. InternalDocs/Spec/13_LoadTest_spec.md의 "기준선 (S0)".
// 연결 대기와 잠금이 없는 조건에서 API별 가장 이상적인 응답 시간을 잰다. 가상 사용자 1명이 API를 하나씩 순서대로 부른다(겹치는 요청 없음).
// 먼저 예열(warmup)을 돌리고 그 결과는 scenario 태그로 뺀다. 본 측정(baseline)은 반복마다 비율 표의 API를 한 번씩 부른다.
// 계정은 마지막 팀의 팀장(읽기와 팀원 API)과 마지막에서 두 번째 팀의 팀장(관리 API)이다.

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

// 읽기(목록, 상세)는 늘 같은 영상과 팀(마지막 팀)에서 재고, 쓰기는 다른 곳에 한다. 같은 곳에 쓰면 500번 동안 스레드와 일정이 쌓여
// 목록이 점점 무거워지고, 기준선(저하율의 분모)이 부푼다(PR #33 리뷰).
// - 스레드 만들기와 답글: 같은 팀의 다른 영상들을 돌아가며 쓴다.
// - 일정 만들기와 수정, 영상 올리기: 다른 팀(마지막에서 두 번째 팀)의 팀장이 한다.
const team = teams[teams.length - 1];
const writeTeam = teams[teams.length - 2];
const leaderOf = (t) => t.members.find((member) => member.role === 'LEADER');
const performance = team.performances.find((p) => p.videos.length > 1);
const readVideo = performance.videos[0];
const writeVideos = team.performances.flatMap((p) => p.videos).filter((id) => id !== readVideo);
let reader = null;
let writer = null;
let round = 0;

/** 비율 표의 API를 한 번씩 부른다. 순서는 화면을 쓰는 순서와 비슷하게 둔다. */
export function run() {
	if (!reader) {
		reader = newSession(leaderOf(team).accountId, leaderOf(team).refreshToken);
		writer = newSession(leaderOf(writeTeam).accountId, leaderOf(writeTeam).refreshToken);
	}
	if (!ensureLoggedIn(reader) || !ensureLoggedIn(writer)) return;
	const scheduleId = team.openSchedules[0];
	const writeVideo = writeVideos[round % writeVideos.length];
	round++;

	request(reader, 'GET', NAMES.me, '/api/me');
	request(reader, 'GET', NAMES.home, '/api/home');
	request(reader, 'GET', NAMES.team, `/api/teams/${team.id}`);
	request(reader, 'GET', NAMES.unseen, '/api/notifications/unseen');
	const page = json(request(reader, 'GET', NAMES.notifications, '/api/notifications'));
	const latestSeq = page?.items?.length > 0 ? page.items[0].seq : 0;
	request(reader, 'PUT', NAMES.opened, '/api/notifications/opened', { seq: latestSeq }, 204);
	request(reader, 'GET', NAMES.schedules, `/api/teams/${team.id}/schedules`);
	request(reader, 'GET', NAMES.schedule, `/api/schedules/${scheduleId}`);
	request(reader, 'GET', NAMES.videos, `/api/performances/${performance.id}/practice-videos`);
	request(reader, 'GET', NAMES.video, `/api/practice-videos/${readVideo}`);
	request(reader, 'PUT', NAMES.view, `/api/practice-videos/${readVideo}/views/me`, undefined, 204);
	request(reader, 'POST', NAMES.play, `/api/practice-videos/${readVideo}/plays`, undefined, 204);
	request(reader, 'GET', NAMES.threads, `/api/practice-videos/${readVideo}/threads`);
	const thread = json(request(reader, 'POST', NAMES.threads, `/api/practice-videos/${writeVideo}/threads`,
		{ positionSeconds: 10, content: '기준선 코멘트' }, 201));
	if (thread?.id) {
		request(reader, 'POST', NAMES.reply, `/api/practice-video-threads/${thread.id}/comments`,
			{ content: '기준선 답글' }, 201);
	}
	const accepted = json(request(reader, 'POST', NAMES.vote, `/api/schedules/${scheduleId}/votes`, { choice: 'YES' }, 202));
	if (accepted?.requestId) {
		request(reader, 'GET', NAMES.voteResult, `/api/vote-requests/${accepted.requestId}`);
	}
	manageSchedule(writer, writeTeam, { think: false });
	if (config.upload?.enabled) uploadVideo(writer, writeTeam, { think: false });
}
