"use k6 = 2.3.0";
// 지점별 측정. InternalDocs/Spec/13_LoadTest_spec.md의 "지점별 시나리오"와 "지점별 측정 스크립트".
// POINT 환경 변수로 지점 하나를 고른다(P1, P2, P3, P6, P7). 숫자는 설정 파일의 points.<지점>에 둔다. 혼합 부하는 깔지 않는다.
// - P1 핫 영상: 큰 팀원 N명이 10초마다 같은 영상에 재생 수와 시청 확인을 동시에 보낸다. 단계 전후의 playCount로 정확성을 본다.
// - P2 영상 목록: 영상이 많은 공연의 목록을 커서를 따라 끝까지 넘기고, 날짜 범위를 바꿔 한 번 더 넘긴다.
// - P3 알림 팬아웃: 팀 크기별 팀장이 일정 5개를 동시에 만든다. 순번 확인은 측정 뒤 points_check.sql로 한다(since는 시작할 때 출력).
// - P6 투표 몰림: 큰 팀마다 정원 5명 일정을 만들고, 모든 팀이 같은 시각에 팀원 전원으로 투표한다. 참여자 목록으로 정원을 본다.
// - P7 한 번씩: 작은 파일 20건 업로드, 알림이 많은 계정의 목록 끝까지.
// 한 가상 사용자가 여러 계정(팀원 전원)을 맡는 지점(P1, P6)은 단계를 가상 사용자 하나 안에서 차례로 돈다. 단계마다 다른 가상 사용자가
// 맡으면 앞 단계가 바꾼 갱신 토큰을 몰라 로그인이 깨진다. 맨 위의 "use k6"는 mixed.js와 같다(xk6-sse 이슈 #90).

import exec from 'k6/execution';
import { check, sleep } from 'k6';
import { Counter, Trend } from 'k6/metrics';
import { config, seconds } from './lib/config.js';
import { slotOf, teams } from './lib/data.js';
import { ensureLoggedIn, newSession } from './lib/auth.js';
import { NAMES, batchMixed, json, request } from './lib/api.js';
import { uploadVideo } from './lib/flows.js';

const POINT = __ENV.POINT;
const POINTS = ['P1', 'P2', 'P3', 'P6', 'P7'];
if (!POINTS.includes(POINT)) {
	throw new Error(`POINT는 ${POINTS.join(', ')} 중 하나다: ${POINT}`);
}
const settings = config.points[POINT];
const RUN = Number(__ENV.RUN ?? '1');

/** 정확성이 어긋난 횟수(P1 재생 수, P2 영상 수, P6 정원, P7 알림 수). 합격 조건이 0이다. */
const mismatch = new Counter('odo_point_mismatch');

/**
 * P6: 같은 시각(fireAt)보다 늦게 투표한 회차 수. 한 회차가 roundSeconds를 넘기면 팀마다 따로 투표해 몰림이 흩어진다.
 * 합격 조건이 0이다(늦은 회차가 있으면 그 측정은 무효, PR #37 리뷰).
 */
const late = new Counter('odo_point_late');

/** P1: 한 주기가 intervalSeconds를 넘긴 횟수. 무효로 만들지 않고 결과에 함께 보인다(느려진 것 자체가 결과다). */
const overrun = new Counter('odo_point_overrun');

/** 늦었다고 보는 허용 오차. */
const LATE_TOLERANCE_MS = 1000;

/** P2: 한 번 넘길 때 받은 페이지 수. */
const pages = new Trend('odo_point_pages');

// ---------- 데이터 ----------

/** 큰 팀: 팀원이 points.bigTeamSize명 이상인 팀(seed.sql의 big_team_size). */
function bigTeamIndexes() {
	const result = [];
	for (let i = 0; i < teams.length; i++) {
		if (teams[i].members.length >= config.points.bigTeamSize) result.push(i);
	}
	return result;
}

function sessionsOf(team) {
	return team.members.map((member) => newSession(member.accountId, member.refreshToken));
}

function leaderIndex(team) {
	return team.members.findIndex((member) => member.role === 'LEADER');
}

function isoAfter(hours) {
	const tenMinutes = 10 * 60 * 1000;
	const at = Date.now() + hours * 3600 * 1000;
	return new Date(Math.floor(at / tenMinutes) * tenMinutes).toISOString();
}

/** 투표를 여는 일정. 팀원 전원(팀장 제외)이 선택 참여라 알림을 받고 투표할 수 있다. */
function scheduleBody(title, capacity = null) {
	return {
		title,
		startAt: isoAfter(72),
		durationMinutes: 120,
		practiceRoomId: null,
		memo: null,
		votingEnabled: true,
		voteDeadline: isoAfter(48),
		capacity,
		requiredAccountIds: [],
	};
}

function waitUntil(epochMillis) {
	const left = (epochMillis - Date.now()) / 1000;
	if (left > 0) sleep(left);
}

function setStep(value) {
	exec.vu.metrics.tags.step = value;
}

// ---------- P1 핫 영상 ----------

function p1Plan() {
	const big = bigTeamIndexes();
	if (big.length === 0) throw new Error('P1: 큰 팀이 없다(points.bigTeamSize)');
	const team = teams[big[0]];
	const videos = team.performances.flatMap((performance) => performance.videos);
	const steps = settings.steps;
	const first = (RUN - 1) * steps.length;
	if (first + steps.length > videos.length) {
		throw new Error(`P1: RUN ${RUN}에 쓸 영상이 모자란다(큰 팀의 영상 ${videos.length}개, 회차마다 ${steps.length}개)`);
	}
	const largest = Math.max(...steps.map((step) => step.n));
	if (largest > team.members.length) {
		throw new Error(`P1: 단계의 N(${largest})이 큰 팀 인원(${team.members.length})보다 많다`);
	}
	return { teamIndex: big[0], videos: videos.slice(first, first + steps.length) };
}

function playCount(session, videoId) {
	return json(request(session, 'GET', NAMES.video, `/api/practice-videos/${videoId}`))?.playCount;
}

export function p1() {
	const plan = p1Plan();
	const team = teams[plan.teamIndex];
	const sessions = sessionsOf(team);
	settings.steps.forEach((step, index) => {
		setStep(`N=${step.n}`);
		const members = sessions.slice(0, step.n).filter((session) => ensureLoggedIn(session));
		const videoId = plan.videos[index];
		const before = playCount(members[0], videoId);
		let played = 0;
		const until = Date.now() + seconds(step.duration) * 1000;
		while (Date.now() < until) {
			const cycleStart = Date.now();
			members.forEach((session) => ensureLoggedIn(session));
			const responses = batchMixed(members.flatMap((session) => [
				{ session, method: 'POST', name: NAMES.play, path: `/api/practice-videos/${videoId}/plays`, expected: 204 },
				{ session, method: 'PUT', name: NAMES.view, path: `/api/practice-videos/${videoId}/views/me`, expected: 204 },
			]));
			played += responses.filter((res, i) => i % 2 === 0 && res.status === 204).length;
			const next = cycleStart + settings.intervalSeconds * 1000;
			if (Date.now() > next) overrun.add(1);
			waitUntil(next);
		}
		const after = playCount(members[0], videoId);
		const ok = check(after - before, { 'P1 늘어난 재생 수 = 보낸 재생 수': (diff) => diff === played });
		if (!ok) mismatch.add(1);
		console.log(`P1 N=${step.n} 영상 ${videoId}: 보낸 재생 수 ${played}, 늘어난 재생 수 ${after - before}`);
	});
}

// ---------- P2 영상 목록 ----------

/** 영상이 많은 공연(points.P2.minVideos개 이상)이 있는 팀의 팀원. 가상 사용자마다 한 명. */
function p2Accounts() {
	const result = [];
	for (let t = 0; t < teams.length; t++) {
		const performance = teams[t].performances.find((p) => p.videos.length >= settings.minVideos);
		if (!performance) continue;
		teams[t].members.forEach((member, m) => result.push({ teamIndex: t, memberIndex: m, performanceId: performance.id,
			videos: performance.videos.length }));
	}
	return result;
}

let p2Accounts_ = null;
let mine = null;

function p2Page(session, performanceId, query) {
	const qs = Object.entries(query).filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
	return json(request(session, 'GET', NAMES.videos, `/api/performances/${performanceId}/practice-videos${qs ? `?${qs}` : ''}`));
}

/** 목록을 커서를 따라 끝까지 넘기고 받은 영상 수를 돌려준다. */
function p2Scroll(session, performanceId, range) {
	let cursor = null;
	let count = 0;
	let pageCount = 0;
	const [min, max] = settings.pageThinkSeconds ?? [0.5, 1];
	do {
		const page = p2Page(session, performanceId, { ...range, cursor });
		if (!page) break;
		count += page.items.length;
		pageCount++;
		cursor = page.nextCursor;
		if (cursor) sleep(min + Math.random() * (max - min));
	} while (cursor);
	pages.add(pageCount);
	return count;
}

function dateDaysAgo(days) {
	return new Date(Date.now() - days * 24 * 3600 * 1000).toISOString().slice(0, 10);
}

export function p2() {
	if (!p2Accounts_) p2Accounts_ = p2Accounts();
	if (!mine) {
		const slot = slotOf(p2Accounts_, 'P2');
		const member = teams[slot.teamIndex].members[slot.memberIndex];
		mine = { session: newSession(member.accountId, member.refreshToken), slot };
	}
	if (!ensureLoggedIn(mine.session)) return;
	const received = p2Scroll(mine.session, mine.slot.performanceId, {});
	const ok = check(received, { 'P2 받은 영상 수 = 공연의 영상 수': (n) => n === mine.slot.videos });
	if (!ok) mismatch.add(1);
	p2Scroll(mine.session, mine.slot.performanceId, { from: dateDaysAgo(settings.rangeDays[0]), to: dateDaysAgo(settings.rangeDays[1]) });
}

// ---------- P3 알림 팬아웃 ----------

/** 팀원이 size명인 팀의 팀장. */
function leadersOfSize(size) {
	const result = [];
	for (let t = 0; t < teams.length; t++) {
		if (teams[t].members.length === size) result.push({ teamIndex: t, memberIndex: leaderIndex(teams[t]) });
	}
	return result;
}

const p3Leaders = {};
const p3Sessions = {};

export function p3() {
	const size = Number(exec.scenario.name.replace('size_', ''));
	if (!p3Leaders[size]) p3Leaders[size] = leadersOfSize(size);
	if (!p3Sessions[size]) {
		const slot = slotOf(p3Leaders[size], `P3 팀 크기 ${size}`);
		const team = teams[slot.teamIndex];
		const leader = team.members[slot.memberIndex];
		p3Sessions[size] = { team, session: newSession(leader.accountId, leader.refreshToken) };
	}
	const { team, session } = p3Sessions[size];
	if (!ensureLoggedIn(session)) return;
	const items = [];
	for (let i = 0; i < settings.schedulesPerBatch; i++) {
		items.push({ session, method: 'POST', name: NAMES.schedules, path: `/api/teams/${team.id}/schedules`,
			body: scheduleBody('P3 측정 일정'), expected: 201 });
	}
	batchMixed(items);
}

// ---------- P6 투표 몰림 ----------

let p6Mine = null;

export function p6(data) {
	const big = bigTeamIndexes();
	const teamOrder = exec.vu.idInTest - 1;
	const team = teams[big[teamOrder]];
	if (!p6Mine) p6Mine = { sessions: sessionsOf(team), leader: leaderIndex(team) };
	const { sessions, leader } = p6Mine;
	const voters = sessions.filter((session, i) => i !== leader);
	let round = 0;
	settings.steps.forEach((step) => {
		setStep(`schedules=${step.schedules}`);
		const mineCount = Math.floor(step.schedules / big.length) + (teamOrder < step.schedules % big.length ? 1 : 0);
		for (let r = 0; r < step.rounds; r++, round++) {
			const fireAt = data.startAt + round * settings.roundSeconds * 1000;
			if (mineCount === 0) {
				waitUntil(fireAt);
				continue;
			}
			ensureLoggedIn(sessions[leader]);
			const scheduleIds = [];
			for (let i = 0; i < mineCount; i++) {
				const created = json(request(sessions[leader], 'POST', NAMES.schedules, `/api/teams/${team.id}/schedules`,
					scheduleBody('P6 측정 일정', settings.capacity), 201));
				if (created?.id) scheduleIds.push(created.id);
			}
			voters.forEach((session) => ensureLoggedIn(session));
			if (Date.now() > fireAt + LATE_TOLERANCE_MS) {
				late.add(1);
				console.log(`P6 팀 ${team.id} 회차 ${round + 1}: 투표 시각보다 ${((Date.now() - fireAt) / 1000).toFixed(1)}초 늦었다`);
			}
			waitUntil(fireAt);
			batchMixed(scheduleIds.flatMap((scheduleId) => voters.map((session) => ({ session, method: 'POST',
				name: NAMES.vote, path: `/api/schedules/${scheduleId}/votes`, body: { choice: 'YES' }, expected: 202 }))));
			sleep(settings.waitSeconds);
			scheduleIds.forEach((scheduleId) => {
				const participants = json(request(sessions[leader], 'GET', NAMES.participants,
					`/api/schedules/${scheduleId}/participants`)) ?? [];
				const confirmed = participants.filter((p) => p.status === 'OPTIONAL' && p.vote === 'YES').length;
				const expected = Math.min(settings.capacity, voters.length);
				const ok = check(confirmed, { 'P6 참여 확정 = 정원': (n) => n === expected });
				if (!ok) {
					mismatch.add(1);
					console.log(`P6 일정 ${scheduleId}: 참여 확정 ${confirmed}, 기대 ${expected}`);
				}
			});
		}
	});
}

// ---------- P7 한 번씩 ----------

/** 알림이 많은 계정: seed.sql처럼 팀 크기가 큰 순, 계정 ID 순으로 points.P7.heavyAccounts명. 그중 첫 계정을 쓴다. */
function heavyAccount() {
	const members = [];
	for (let t = 0; t < teams.length; t++) {
		teams[t].members.forEach((member) => members.push({ size: teams[t].members.length, member }));
	}
	members.sort((a, b) => b.size - a.size || a.member.accountId - b.member.accountId);
	return members[0].member;
}

/** 업로드할 팀: 큰 팀이 아니고 곡이 있는 첫 팀. 팀장이 홀수 번째 곡의 담당이다(seed.sql). */
function uploadTeam() {
	for (let t = 0; t < teams.length; t++) {
		const team = teams[t];
		if (team.members.length < config.points.bigTeamSize && team.performances.some((p) => p.songs.length > 0)) return team;
	}
	throw new Error('P7: 영상을 올릴 팀이 없다');
}

export function p7Upload() {
	const team = uploadTeam();
	const leader = team.members[leaderIndex(team)];
	const session = newSession(leader.accountId, leader.refreshToken);
	for (let i = 0; i < settings.uploads; i++) {
		if (!ensureLoggedIn(session)) return;
		uploadVideo(session, team, { think: false });
	}
}

export function p7Notifications() {
	const member = heavyAccount();
	const session = newSession(member.accountId, member.refreshToken);
	if (!ensureLoggedIn(session)) return;
	let cursor = null;
	let count = 0;
	do {
		const page = json(request(session, 'GET', NAMES.notifications, `/api/notifications${cursor ? `?cursor=${cursor}` : ''}`));
		if (!page) break;
		count += page.items.length;
		cursor = page.nextCursor;
	} while (cursor);
	const ok = check(count, { 'P7 넘긴 알림 수 = 그 계정의 알림 수': (n) => n === settings.heavyNotifications });
	if (!ok) {
		mismatch.add(1);
		console.log(`P7 알림 ${count}건, 기대 ${settings.heavyNotifications}건`);
	}
}

// ---------- 시나리오 ----------

function scenarios() {
	if (POINT === 'P1') {
		return { p1: { executor: 'per-vu-iterations', vus: 1, iterations: 1, maxDuration: '6h', exec: 'p1' } };
	}
	if (POINT === 'P2') {
		const most = Math.max(...settings.stages.map((stage) => stage.target));
		const accounts = p2Accounts().length;
		if (most > accounts) throw new Error(`P2: 동시 사용자(${most})가 영상이 많은 공연의 팀원 수(${accounts})보다 많다`);
		return { p2: { executor: 'ramping-vus', startVUs: 0, stages: settings.stages, gracefulRampDown: '30s', exec: 'p2' } };
	}
	if (POINT === 'P3') {
		// 팀 크기마다 차례로. 앞 구간이 끝난 뒤 다음 구간이 시작하도록 시작 시각을 쌓는다
		const result = {};
		let start = 0;
		// 모든 팀 크기에 같은 가상 사용자 수를 쓴다. 구간들이 가상 사용자를 돌려쓰므로, 어느 구간에서든 가상 사용자 번호가 그 크기의
		// 팀장 수 안에 있어야 계정이 겹치지 않는다. 그래서 가장 적은 크기(대개 큰 팀)의 팀장 수를 넘지 못한다
		const vus = settings.vus;
		settings.sizes.forEach((size) => {
			const leaders = leadersOfSize(size).length;
			if (vus > leaders) {
				throw new Error(`P3: 가상 사용자(${vus})가 팀원이 ${size}명인 팀의 팀장 수(${leaders})보다 많다. points.P3.vus를 줄인다`);
			}
			result[`size_${size}`] = {
				executor: 'ramping-arrival-rate', startTime: `${start}s`, timeUnit: '1m', startRate: 0,
				stages: settings.stages, preAllocatedVUs: vus, maxVUs: vus, gracefulStop: '30s', exec: 'p3',
				tags: { step: `size=${size}` },
			};
			start += settings.stages.reduce((sum, stage) => sum + seconds(stage.duration), 0) + 30;
		});
		return result;
	}
	if (POINT === 'P6') {
		const big = bigTeamIndexes();
		return { p6: { executor: 'per-vu-iterations', vus: big.length, iterations: 1, maxDuration: '6h', exec: 'p6' } };
	}
	return {
		upload: { executor: 'per-vu-iterations', vus: 1, iterations: 1, maxDuration: '1h', exec: 'p7Upload' },
		notifications: { executor: 'per-vu-iterations', vus: 1, iterations: 1, maxDuration: '1h', exec: 'p7Notifications' },
	};
}

/** P6의 배치 하나: 큰 팀 하나의 팀원 전원 × 그 팀이 맡는 일정 수. P1: 큰 팀원 N명 × 2(재생 수, 시청 확인). */
function largestBatch() {
	const big = bigTeamIndexes();
	const bigSize = big.length > 0 ? teams[big[0]].members.length : 1;
	if (POINT === 'P1') return 2 * Math.max(...settings.steps.map((step) => step.n));
	if (POINT === 'P6') {
		const most = Math.max(...settings.steps.map((step) => Math.ceil(step.schedules / Math.max(big.length, 1))));
		return bigSize * most;
	}
	return settings.schedulesPerBatch ?? 20;
}

export const options = {
	scenarios: scenarios(),
	thresholds: {
		checks: ['rate==1'],
		odo_login_failures: ['count==0'],
		odo_point_mismatch: ['count==0'],
		odo_point_late: ['count==0'],
	},
	systemTags: ['status', 'method', 'name', 'scenario', 'expected_response', 'check', 'error_code'],
	tags: { point: POINT },
	// 배치를 나누지 않고 한 번에 보낸다(13 spec의 검증 K8과 같은 이유)
	batchPerHost: 0,
	batch: largestBatch(),
};

/** P3: 순번 확인(points_check.sql)에 쓸 측정 시작 시각을 출력한다. P6: 모든 팀이 같이 쓸 첫 투표 시각. */
export function setup() {
	const startedAt = new Date().toISOString();
	console.log(`${POINT} since=${startedAt} RUN=${RUN}`);
	return { startAt: Date.now() + (settings.firstRoundDelaySeconds ?? 15) * 1000 };
}
