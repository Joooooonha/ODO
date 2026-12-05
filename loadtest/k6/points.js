"use k6 = 2.3.0";
// 지점별 측정. InternalDocs/Spec/13_LoadTest_spec.md의 "지점별 시나리오"와 "지점별 측정 스크립트".
// POINT 환경 변수로 지점 하나를 고른다(P1, P1T, P2, P3, P4, P5, P6, P7, P8, C1). 숫자는 설정 파일의 points.<지점>에 둔다. 혼합 부하는 깔지 않는다.
// - P1 핫 영상: 큰 팀원 N명이 10초마다 같은 영상에 재생 수와 시청 확인을 동시에 보낸다. 단계 전후의 playCount로 정확성을 본다.
// - P1T 핫 영상 한계 TPS: 팀원마다 가상 사용자 하나가 같은 영상에 재생 수와 시청 확인을 보내고, 목표 RPS를 계단으로 올린다
//   (13 spec "P1 한계 TPS 측정").
// - P2 영상 목록: 영상이 많은 공연의 목록을 커서를 따라 끝까지 넘기고, 날짜 범위를 바꿔 한 번 더 넘긴다. 반복마다 첫 화면을 한 번 부른다
//   (보지 않은 영상이 공연의 영상 수만큼 커지는 경우, 01_Home_spec.md의 "개수 상한").
// - P3 알림 팬아웃: 팀 크기별 팀장이 일정 5개를 동시에 만든다. 순번 확인은 측정 뒤 points_check.sql로 한다(since는 시작할 때 출력).
// - P6 투표 몰림: 큰 팀마다 정원 5명 일정을 만들고, 모든 팀이 같은 시각에 팀원 전원으로 투표한다. 참여자 목록으로 정원을 본다.
// - P7 한 번씩: 작은 파일 20건 업로드, 알림이 많은 계정의 목록 끝까지.
// - P4 연결 수: 단계마다 연결을 더 열어 끝까지 들고, 연결된 팀의 팀장이 일정을 만들어 알림을 일정한 비율로 보낸다.
// - P5 재연결 몰림: 연결을 들고 알림을 만드는 동안 측정하는 사람이 파드를 다시 시작한다. 다시 붙는 시간과 실패를 남긴다.
// - P8 알림 만들기와 실시간 전달: 보통 크기의 여러 팀에서 팀원이 연결을 들고, 팀장들의 일정 만들기를 번갈아 목표 RPS까지 계단으로
//   올린다. STREAM=off면 연결 없이 만들기만 한다(13 spec "P8 알림 만들기와 실시간 전달").
// - C1 여러 서버 정합성: 연결, 일정 동시 만들기, 투표 몰림(P6과 같은 함수)을 함께 돈다. 파드 2개와 줄이기는 측정하는 사람이 한다.
// 한 가상 사용자가 여러 계정(팀원 전원)을 맡는 지점(P1, P6)은 단계를 가상 사용자 하나 안에서 차례로 돈다. 단계마다 다른 가상 사용자가
// 맡으면 앞 단계가 바꾼 갱신 토큰을 몰라 로그인이 깨진다. 맨 위의 "use k6"는 mixed.js와 같다(xk6-sse 이슈 #90).

import exec from 'k6/execution';
import { SharedArray } from 'k6/data';
import { check, sleep } from 'k6';
import { Counter, Trend } from 'k6/metrics';
import { config, seconds } from './lib/config.js';
import { managerAccounts, requireListSize, slotOf, streamAccounts, teams } from './lib/data.js';
import { ensureLoggedIn, newSession } from './lib/auth.js';
import { NAMES, batchMixed, json, request } from './lib/api.js';
import { uploadVideo } from './lib/flows.js';
import { holdConnection } from './lib/stream.js';

const POINT = __ENV.POINT;
const CONNECTION_POINTS = ['P4', 'P5', 'C1'];
const POINTS = ['P1', 'P1T', 'P2', 'P3', 'P6', 'P7', 'P8', ...CONNECTION_POINTS];
if (!POINTS.includes(POINT)) {
	throw new Error(`POINT는 ${POINTS.join(', ')} 중 하나다: ${POINT}`);
}
const settings = config.points[POINT];
const RUN = Number(__ENV.RUN ?? '1');
/** P8: 'off'면 실시간 연결 없이 만들기만 한다(실행 A). */
const STREAM = __ENV.STREAM ?? 'on';
if (!['on', 'off'].includes(STREAM)) {
	throw new Error(`STREAM은 on이나 off다: ${STREAM}`);
}

/** 정확성이 어긋난 횟수(P1 재생 수, P2 영상 수, P6 정원, P7 알림 수). 합격 조건이 0이다. */
const mismatch = new Counter('odo_point_mismatch');

/**
 * P6: 같은 시각(fireAt)보다 늦게 투표한 회차 수. 한 회차가 roundSeconds를 넘기면 팀마다 따로 투표해 몰림이 흩어진다.
 * 합격 조건이 0이다(늦은 회차가 있으면 그 측정은 무효, PR #37 리뷰).
 */
const late = new Counter('odo_point_late');

/** P1: 한 주기가 intervalSeconds를 넘긴 횟수. 무효로 만들지 않고 결과에 함께 보인다(느려진 것 자체가 결과다). */
const overrun = new Counter('odo_point_overrun');

/** P1T: 204를 받은 재생 요청 수. 끝의 늘어난 재생 수와 같아야 한다. */
const plays = new Counter('odo_p1t_plays');

/** 늦었다고 보는 허용 오차. */
const LATE_TOLERANCE_MS = 1000;

/** P2: 한 번 넘길 때 받은 페이지 수. */
const pages = new Trend('odo_point_pages');

// ---------- 데이터 ----------

/**
 * 전체 팀을 훑는 목록은 SharedArray로 프로세스마다 한 번만 만든다. 가상 사용자마다 훑으면 teams를 읽을 때마다 팀 하나를 다시 풀어야
 * 해서 측정 규모(13,510팀)에서는 가상 사용자를 만드는 데 오래 걸린다(13 spec의 "밤 측정").
 */
const bigTeamList = new SharedArray('bigTeams', () => {
	const result = [];
	for (let i = 0; i < teams.length; i++) {
		if (teams[i].members.length >= config.points.bigTeamSize) result.push(i);
	}
	return result;
});

/** 큰 팀: 팀원이 points.bigTeamSize명 이상인 팀(seed.sql의 big_team_size). */
function bigTeamIndexes() {
	return Array.from({ length: bigTeamList.length }, (_, i) => bigTeamList[i]);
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

// ---------- P1T 핫 영상 한계 TPS ----------

/** 큰 팀의 같은 영상 하나. 팀원 앞의 vus명이 가상 사용자 하나씩이고, 그다음 한 명이 앞뒤의 재생 수를 확인한다. */
function p1tPlan() {
	const big = bigTeamIndexes();
	if (big.length === 0) throw new Error('P1T: 큰 팀이 없다(points.bigTeamSize)');
	const team = teams[big[0]];
	if (settings.vus >= team.members.length) {
		throw new Error(`P1T: 가상 사용자(${settings.vus})와 확인용 계정 하나가 큰 팀 인원(${team.members.length})보다 많다`);
	}
	// 몰림 P1이 영상 목록의 앞에서부터 쓰므로 끝에서부터 쓴다
	const videos = team.performances.flatMap((performance) => performance.videos);
	if (!(RUN >= 1 && RUN <= videos.length)) {
		throw new Error(`P1T: RUN ${RUN}에 쓸 영상이 없다(큰 팀의 영상 ${videos.length}개)`);
	}
	return { members: team.members, videoId: videos[videos.length - RUN] };
}

/** 계단. 설정은 목표 RPS이고, 반복 하나가 요청 2건이라 반복의 초당 시작 수는 RPS ÷ 2다. */
function p1tStages() {
	const target = (rps) => {
		if (rps % 2 !== 0) throw new Error(`P1T: RPS는 짝수다(반복 하나가 요청 2건): ${rps}`);
		return rps / 2;
	};
	const step = (rps, ramp, hold) => [{ duration: ramp, target: target(rps) }, { duration: hold, target: target(rps) }];
	const { warmup, ramp, hold, levels } = settings;
	return [...step(warmup.rps, warmup.ramp, warmup.hold), ...levels.flatMap((rps) => step(rps, ramp, hold))];
}

/** 이 가상 사용자의 계정과 영상. 갱신 토큰이 쓸 때마다 바뀌므로 가상 사용자마다 계정 하나를 끝까지 쓴다. */
let p1tMine = null;

export function p1t() {
	if (!p1tMine) {
		const index = exec.vu.idInTest - 1;
		if (index >= settings.vus) exec.test.abort(`P1T: 가상 사용자 ${exec.vu.idInTest}번에게 줄 계정이 없다`);
		const { members, videoId } = p1tPlan();
		p1tMine = { session: newSession(members[index].accountId, members[index].refreshToken), videoId };
	}
	const { session, videoId } = p1tMine;
	if (!ensureLoggedIn(session)) return;
	const [played] = batchMixed([
		{ session, method: 'POST', name: NAMES.play, path: `/api/practice-videos/${videoId}/plays`, expected: 204 },
		{ session, method: 'PUT', name: NAMES.view, path: `/api/practice-videos/${videoId}/views/me`, expected: 204 },
	]);
	if (played.status === 204) plays.add(1);
}

/** 부하 전의 재생 수. 확인용 계정은 부하에 쓰지 않는다. */
function p1tBefore() {
	const { members, videoId } = p1tPlan();
	const checker = members[settings.vus];
	const session = newSession(checker.accountId, checker.refreshToken);
	const before = ensureLoggedIn(session) ? playCount(session, videoId) : undefined;
	if (before === undefined) throw new Error(`P1T: 확인용 계정 ${checker.accountId}가 영상 ${videoId}의 재생 수를 읽지 못했다`);
	console.log(`P1T 영상 ${videoId}: 시작 재생 수 ${before}, 확인용 계정 ${checker.accountId}`);
	return { videoId, before, session };
}

function p1tAfter({ videoId, before, session }) {
	const after = ensureLoggedIn(session) ? playCount(session, videoId) : undefined;
	console.log(`P1T 영상 ${videoId}: 시작 재생 수 ${before}, 끝 재생 수 ${after}, 늘어난 재생 수 ${after - before}`
		+ '(odo_p1t_plays와 같아야 한다)');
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
	request(mine.session, 'GET', NAMES.home, '/api/home');
	const received = p2Scroll(mine.session, mine.slot.performanceId, {});
	const ok = check(received, { 'P2 받은 영상 수 = 공연의 영상 수': (n) => n === mine.slot.videos });
	if (!ok) mismatch.add(1);
	p2Scroll(mine.session, mine.slot.performanceId, { from: dateDaysAgo(settings.rangeDays[0]), to: dateDaysAgo(settings.rangeDays[1]) });
}

// ---------- P3 알림 팬아웃 ----------

/** 팀 크기마다 그 크기인 팀의 팀장. 한 번만 만든다. */
const p3Leaders = {};
if (POINT === 'P3') {
	settings.sizes.forEach((size) => {
		p3Leaders[size] = new SharedArray(`leaders_${size}`, () => {
			const result = [];
			for (let t = 0; t < teams.length; t++) {
				const team = teams[t];
				if (team.members.length === size) result.push({ teamIndex: t, memberIndex: leaderIndex(team) });
			}
			return result;
		});
	});
}
const p3Sessions = {};

export function p3() {
	const size = Number(exec.scenario.name.replace('size_', ''));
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

/**
 * 투표 몰림. 큰 팀 하나를 맡아 회차마다 정원 일정을 만들고, 모든 팀이 같은 시각에 팀원 전원으로 투표한 뒤 정원을 확인한다.
 * P6과 C1이 쓴다. teamIndexes는 쓰는 큰 팀들이고, 그중 몇 번째를 맡을지는 시나리오 반복 번호로 정한다. C1처럼 한 실행에
 * 시나리오가 여럿이면 가상 사용자 번호가 시나리오끼리 섞이기 때문이다. P6만 돌 때는 반복 번호 = 가상 사용자 번호 - 1이다.
 */
function voteRounds(vote, teamIndexes, data, label) {
	const teamOrder = exec.scenario.iterationInTest;
	const team = teams[teamIndexes[teamOrder]];
	const sessions = sessionsOf(team);
	const leader = leaderIndex(team);
	const voters = sessions.filter((session, i) => i !== leader);
	let round = 0;
	vote.steps.forEach((step) => {
		setStep(`schedules=${step.schedules}`);
		const mineCount = Math.floor(step.schedules / teamIndexes.length) + (teamOrder < step.schedules % teamIndexes.length ? 1 : 0);
		for (let r = 0; r < step.rounds; r++, round++) {
			const fireAt = data.startAt + round * vote.roundSeconds * 1000;
			if (mineCount === 0) {
				waitUntil(fireAt);
				continue;
			}
			ensureLoggedIn(sessions[leader]);
			const scheduleIds = [];
			for (let i = 0; i < mineCount; i++) {
				const created = json(request(sessions[leader], 'POST', NAMES.schedules, `/api/teams/${team.id}/schedules`,
					scheduleBody(`${label} 측정 일정`, vote.capacity), 201));
				if (created?.id) scheduleIds.push(created.id);
			}
			voters.forEach((session) => ensureLoggedIn(session));
			if (Date.now() > fireAt + LATE_TOLERANCE_MS) {
				late.add(1);
				console.log(`${label} 팀 ${team.id} 회차 ${round + 1}: 투표 시각보다 ${((Date.now() - fireAt) / 1000).toFixed(1)}초 늦었다`);
			}
			waitUntil(fireAt);
			batchMixed(scheduleIds.flatMap((scheduleId) => voters.map((session) => ({ session, method: 'POST',
				name: NAMES.vote, path: `/api/schedules/${scheduleId}/votes`, body: { choice: 'YES' }, expected: 202 }))));
			sleep(vote.waitSeconds);
			scheduleIds.forEach((scheduleId) => {
				const participants = json(request(sessions[leader], 'GET', NAMES.participants,
					`/api/schedules/${scheduleId}/participants`)) ?? [];
				const confirmed = participants.filter((p) => p.status === 'OPTIONAL' && p.vote === 'YES').length;
				const expected = Math.min(vote.capacity, voters.length);
				const ok = check(confirmed, { 'P6 참여 확정 = 정원': (n) => n === expected });
				if (!ok) {
					mismatch.add(1);
					console.log(`${label} 일정 ${scheduleId}: 참여 확정 ${confirmed}, 기대 ${expected}`);
				}
			});
		}
	});
}

export function p6(data) {
	voteRounds(settings, bigTeamIndexes(), data, 'P6');
}

// ---------- P4, P5, C1 연결 ----------
// 13 spec의 "연결 지점 스크립트". 연결은 연결 팀의 팀장이 아닌 팀원(streamAccounts), 알림을 만드는 쪽은 연결 팀의 팀장
// (managerAccounts, 연결 팀 순서와 같다). 목록의 몇 번째를 쓸지는 시나리오 반복 번호에 앞 단계까지의 수를 더해 정한다.
// 시나리오마다 반복을 한 번만 하고(per-vu-iterations) 그 안에서 끝 시각까지 돈다.

/** 지점의 단계(P4는 여러 개, P5와 C1은 하나). 각 단계는 { connections, duration }. */
function connectionSteps() {
	if (POINT === 'P4') return settings.steps;
	return [{ connections: settings.connections, duration: settings.duration }];
}

function totalSeconds() {
	return connectionSteps().reduce((sum, step) => sum + seconds(step.duration), 0);
}

/** 단계 k가 시작하는 때(측정 시작부터 초). */
function stepStart(k) {
	return connectionSteps().slice(0, k).reduce((sum, step) => sum + seconds(step.duration), 0);
}

/** 지금 시각의 단계 태그. 연결은 앞 단계부터 들고 있으므로 연결을 연 단계가 아니라 지금 시각으로 정한다(P4만). */
function stepTagsAt(t0) {
	if (POINT !== 'P4') return () => undefined;
	const steps = connectionSteps();
	return () => {
		const elapsed = (Date.now() - t0) / 1000;
		let k = 0;
		while (k + 1 < steps.length && elapsed >= stepStart(k + 1)) k++;
		return { step: `connections=${steps[k].connections}` };
	};
}

/** 만드는 팀(연결 팀의 앞에서 creators개)의 팀원이 모두 첫 단계의 연결 안에 있는지. 아니면 시작 전에 멈춘다(검증 PK10). */
function requireCreatorsConnected() {
	const first = connectionSteps()[0].connections;
	const creators = settings.creators;
	if (creators > managerAccounts.length) {
		throw new Error(`${POINT}: 만드는 팀장 수(${creators})가 연결 팀 수(${managerAccounts.length})보다 많다`);
	}
	let needed = 0;
	for (let i = 0; i < creators; i++) {
		needed += teams[managerAccounts[i].teamIndex].members.filter((member) => member.role !== 'LEADER').length;
	}
	if (needed > first) {
		throw new Error(`${POINT}: 만드는 팀 ${creators}개의 팀원(${needed}명)이 첫 단계의 연결(${first}개) 안에 모두 들지 않는다. `
			+ 'creators를 줄이거나 첫 단계의 연결을 늘린다');
	}
	const most = Math.max(...connectionSteps().map((step) => step.connections));
	requireListSize(streamAccounts, `${POINT} 연결`, most);
}

/** 다시 시도할 때까지 기다리는 시간: 서버가 보낸 retry(3초) + 무작위 대기(13 spec "다시 붙기", 11 spec "다시 붙는 시각 흩기"). */
function reconnectWait() {
	return 3 + Math.random() * (settings.reconnectJitterSeconds ?? 0);
}

/** 연결 하나를 끝 시각까지 든다. 닫히면 화면 규칙대로 기다렸다가 마지막 순번으로 다시 붙는다. */
export function connection(data) {
	const k = Number(exec.scenario.name.replace('connections_', ''));
	const steps = connectionSteps();
	const before = k === 0 ? 0 : steps[k - 1].connections;
	const index = before + exec.scenario.iterationInTest;
	const slot = streamAccounts[index];
	const member = teams[slot.teamIndex].members[slot.memberIndex];
	const state = { session: newSession(member.accountId, member.refreshToken), lastSeq: null, closedAt: null };
	const added = steps[k].connections - before;
	sleep((settings.rampSeconds ?? 0) * (exec.scenario.iterationInTest / Math.max(added, 1)));
	const endAt = data.t0 + totalSeconds() * 1000;
	const tags = stepTagsAt(data.t0);
	while (Date.now() < endAt) {
		holdConnection(state.session, state, tags);
		const left = (endAt - Date.now()) / 1000;
		if (left <= 0) break;
		sleep(Math.min(reconnectWait(), left));
	}
}

/** 팀장 하나가 간격마다 투표를 여는 일정을 만든다(C1은 한 번에 schedulesPerBatch개를 동시에). 팀원 전원에게 알림이 간다. */
export function creator(data) {
	const slot = managerAccounts[exec.scenario.iterationInTest];
	const team = teams[slot.teamIndex];
	const leader = team.members[slot.memberIndex];
	const session = newSession(leader.accountId, leader.refreshToken);
	const interval = settings.createIntervalSeconds;
	sleep(interval * (exec.scenario.iterationInTest / settings.creators));
	const endAt = data.t0 + totalSeconds() * 1000;
	const count = POINT === 'C1' ? settings.schedulesPerBatch : 1;
	while (Date.now() < endAt) {
		const cycleStart = Date.now();
		if (ensureLoggedIn(session)) {
			const items = [];
			for (let i = 0; i < count; i++) {
				items.push({ session, method: 'POST', name: NAMES.schedules, path: `/api/teams/${team.id}/schedules`,
					body: scheduleBody(`${POINT} 측정 일정`), expected: 201 });
			}
			batchMixed(items);
		}
		waitUntil(Math.min(cycleStart + interval * 1000, endAt));
	}
}

/** C1의 투표 팀: 큰 팀 중 연결 팀이 아닌 팀. 연결 팀의 팀장은 만들기가 쓴다. */
function c1VoteTeams() {
	const stream = new Set(managerAccounts.map((slot) => slot.teamIndex));
	return bigTeamIndexes().filter((index) => !stream.has(index));
}

export function c1Vote(data) {
	voteRounds(settings.vote, c1VoteTeams(), data, 'C1');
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

// ---------- P8 알림 만들기와 실시간 전달 ----------
// 13 spec의 "P8 알림 만들기와 실시간 전달". 설정한 크기의 팀을 팀 ID 순으로 정한 수만큼 고르고, 크기들이 고르게 섞이도록 번갈아 놓는다.
// 팀장은 만들기만 하고, 팀장이 아닌 팀원 전원이 연결을 든다. 도착률 실행기는 어느 가상 사용자가 어느 반복을 맡을지 정하지 않으므로,
// 갱신 토큰이 바뀌는 팀장의 로그인은 setup에서 한 번만 하고 접근 토큰을 나눠 쓴다(실행이 토큰 만료 전에 끝나야 한다).

const p8TeamList = POINT !== 'P8' ? null : new SharedArray('p8Teams', () => {
	const bySize = settings.teams.map(({ size, count }) => {
		const found = [];
		for (let t = 0; t < teams.length && found.length < count; t++) {
			if (teams[t].members.length === size) found.push(t);
		}
		if (found.length < count) throw new Error(`P8: 팀원이 ${size}명인 팀이 ${count}개보다 적다(${found.length}개)`);
		return found.map((teamIndex, i) => ({ teamIndex, order: (i + 0.5) / count }));
	});
	return bySize.flat().sort((a, b) => a.order - b.order || a.teamIndex - b.teamIndex).map((entry) => entry.teamIndex);
});

/** 연결 목록: 고른 팀의 팀장이 아닌 팀원. */
const p8Streams = POINT !== 'P8' ? null : new SharedArray('p8Streams', () => {
	const result = [];
	for (let i = 0; i < p8TeamList.length; i++) {
		const teamIndex = p8TeamList[i];
		teams[teamIndex].members.forEach((member, memberIndex) => {
			if (member.role !== 'LEADER') result.push({ teamIndex, memberIndex });
		});
	}
	return result;
});

/** 만들기를 시작하는 때(측정 시작부터 초). 연결이 있으면 다 열고 쉰 뒤다. */
function p8LoadOffset() {
	return STREAM === 'on' ? settings.rampSeconds + settings.idleSeconds : 0;
}

function p8LoadSeconds() {
	return settings.levels.length * (seconds(settings.ramp) + seconds(settings.hold));
}

function p8Stages() {
	return settings.levels.flatMap((rate) => [{ duration: settings.ramp, target: rate }, { duration: settings.hold, target: rate }]);
}

/** 지금의 단계 태그. 만들기 전은 connect다. */
function p8Step(t0) {
	const elapsed = (Date.now() - t0) / 1000 - p8LoadOffset();
	if (elapsed < 0) return 'connect';
	const k = Math.min(Math.floor(elapsed / (seconds(settings.ramp) + seconds(settings.hold))), settings.levels.length - 1);
	return `rate=${settings.levels[k]}`;
}

function p8Scenarios() {
	const offset = p8LoadOffset();
	const total = offset + p8LoadSeconds();
	const result = {
		create: {
			executor: 'ramping-arrival-rate', startTime: `${offset}s`, timeUnit: '1s', startRate: 0, stages: p8Stages(),
			preAllocatedVUs: settings.vus, maxVUs: settings.vus, gracefulStop: '30s', exec: 'p8Create',
		},
	};
	if (STREAM === 'on') {
		result.connections = {
			executor: 'per-vu-iterations', vus: p8Streams.length, iterations: 1, maxDuration: `${Math.ceil(total) + 30}s`,
			gracefulStop: '5s', exec: 'p8Connection',
		};
	}
	return result;
}

/** 팀장 전원을 한 번 로그인한다. */
function p8Setup(t0) {
	const leaders = [];
	for (let i = 0; i < p8TeamList.length; i++) {
		const team = teams[p8TeamList[i]];
		const leader = team.members[leaderIndex(team)];
		const session = newSession(leader.accountId, leader.refreshToken);
		if (!ensureLoggedIn(session)) throw new Error(`P8: 팀장 ${leader.accountId}이 로그인하지 못했다`);
		leaders.push({ teamId: team.id, accessToken: session.accessToken, expiresAt: session.expiresAt });
	}
	const start = Date.now();
	const end = start + (p8LoadOffset() + p8LoadSeconds()) * 1000;
	const earliest = Math.min(...leaders.map((leader) => leader.expiresAt)) - 30 * 1000;
	if (end > earliest) {
		throw new Error(`P8: 실행이 팀장의 접근 토큰보다 길다(${Math.ceil((end - earliest) / 1000)}초 초과)`);
	}
	console.log(`P8 STREAM=${STREAM} 팀 ${p8TeamList.length}개, 연결 ${STREAM === 'on' ? p8Streams.length : 0}개, `
		+ `로그인에 ${((start - t0) / 1000).toFixed(1)}초`);
	console.log(`P8 loadStart=${start + p8LoadOffset() * 1000}`);
	return { t0: start, leaders };
}

export function p8Create(data) {
	const leader = data.leaders[exec.scenario.iterationInTest % data.leaders.length];
	setStep(p8Step(data.t0));
	const session = { accessToken: leader.accessToken };
	request(session, 'POST', NAMES.schedules, `/api/teams/${leader.teamId}/schedules`, scheduleBody('P8 측정 일정'), 201);
}

export function p8Connection(data) {
	const index = exec.scenario.iterationInTest;
	const slot = p8Streams[index];
	const member = teams[slot.teamIndex].members[slot.memberIndex];
	const state = { session: newSession(member.accountId, member.refreshToken), lastSeq: null, closedAt: null };
	sleep(settings.rampSeconds * (index / p8Streams.length));
	const endAt = data.t0 + (p8LoadOffset() + p8LoadSeconds()) * 1000;
	const tags = () => ({ step: p8Step(data.t0) });
	while (Date.now() < endAt) {
		holdConnection(state.session, state, tags);
		const left = (endAt - Date.now()) / 1000;
		if (left <= 0) break;
		sleep(Math.min(reconnectWait(), left));
	}
}

// ---------- 시나리오 ----------

/** P4, P5, C1: 단계마다 연결 시나리오 하나(앞 단계의 연결은 끝까지 든다)와 만들기 시나리오 하나. C1은 투표를 더한다. */
function connectionScenarios() {
	requireCreatorsConnected();
	const steps = connectionSteps();
	const total = totalSeconds();
	const result = {};
	steps.forEach((step, k) => {
		const before = k === 0 ? 0 : steps[k - 1].connections;
		const added = step.connections - before;
		if (added <= 0) throw new Error(`${POINT}: 단계의 연결 수는 앞 단계보다 많아야 한다(${step.connections})`);
		const start = stepStart(k);
		result[`connections_${k}`] = {
			executor: 'per-vu-iterations', vus: added, iterations: 1, startTime: `${start}s`,
			maxDuration: `${Math.ceil(total - start) + 5}s`, gracefulStop: '5s', exec: 'connection',
		};
	});
	result.create = {
		executor: 'per-vu-iterations', vus: settings.creators, iterations: 1, startTime: `${settings.rampSeconds ?? 0}s`,
		maxDuration: `${Math.ceil(total) + 5}s`, gracefulStop: '5s', exec: 'creator',
	};
	if (POINT === 'C1') {
		const voteTeams = c1VoteTeams();
		if (voteTeams.length === 0) throw new Error('C1: 연결 팀이 아닌 큰 팀이 없다(투표에 쓴다)');
		result.vote = { executor: 'per-vu-iterations', vus: voteTeams.length, iterations: 1, maxDuration: `${Math.ceil(total) + 5}s`,
			gracefulStop: '5s', exec: 'c1Vote' };
	}
	return result;
}

function scenarios() {
	if (CONNECTION_POINTS.includes(POINT)) return connectionScenarios();
	if (POINT === 'P8') return p8Scenarios();
	if (POINT === 'P1') {
		return { p1: { executor: 'per-vu-iterations', vus: 1, iterations: 1, maxDuration: '6h', exec: 'p1' } };
	}
	if (POINT === 'P1T') {
		p1tPlan();
		return {
			p1t: {
				executor: 'ramping-arrival-rate', timeUnit: '1s', startRate: 0, stages: p1tStages(),
				preAllocatedVUs: settings.vus, maxVUs: settings.vus, gracefulStop: '30s', exec: 'p1t',
			},
		};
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
			const leaders = p3Leaders[size].length;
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

/**
 * 합격 조건. P4, P5, C1은 응답 코드 100%와 로그인 실패 0을 두지 않는다. 무너질 때까지 늘리거나 파드가 내려가는 동안의 실패가
 * 결과이기 때문이다. 정확성(빠짐과 겹침)만 둔다(13 spec "연결 지점 스크립트").
 */
function thresholds() {
	if (POINT === 'P4') return { odo_stream_gaps: ['count==0'] };
	// 무너지는 단계까지 올리므로 응답 코드는 합격 조건으로 두지 않는다. 단계별 판정은 p8.sh의 표로 한다
	if (POINT === 'P8') return { odo_stream_gaps: ['count==0'], odo_stream_resets: ['count==0'] };
	if (POINT === 'P5') return { odo_stream_gaps: ['count==0'], odo_stream_resets: ['count==0'] };
	if (POINT === 'C1') return { odo_stream_gaps: ['count==0'], odo_point_mismatch: ['count==0'], odo_point_late: ['count==0'] };
	return {
		checks: ['rate==1'],
		odo_login_failures: ['count==0'],
		odo_point_mismatch: ['count==0'],
		odo_point_late: ['count==0'],
	};
}

/** P6의 배치 하나: 큰 팀 하나의 팀원 전원 × 그 팀이 맡는 일정 수. P1: 큰 팀원 N명 × 2(재생 수, 시청 확인). */
function largestBatch() {
	const big = bigTeamIndexes();
	const bigSize = big.length > 0 ? teams[big[0]].members.length : 1;
	if (POINT === 'P1') return 2 * Math.max(...settings.steps.map((step) => step.n));
	if (POINT === 'P1T' || POINT === 'P8') return 2;
	if (POINT === 'P6') {
		const most = Math.max(...settings.steps.map((step) => Math.ceil(step.schedules / Math.max(big.length, 1))));
		return bigSize * most;
	}
	if (POINT === 'C1') {
		const voteTeams = Math.max(c1VoteTeams().length, 1);
		const most = Math.max(...settings.vote.steps.map((step) => Math.ceil(step.schedules / voteTeams)));
		return Math.max(bigSize * most, settings.schedulesPerBatch);
	}
	return settings.schedulesPerBatch ?? 20;
}

export const options = {
	scenarios: scenarios(),
	thresholds: thresholds(),
	systemTags: ['status', 'method', 'name', 'scenario', 'expected_response', 'check', 'error_code'],
	tags: { point: POINT },
	// P8은 setup에서 팀장 수백 명을 차례로 로그인한다
	setupTimeout: '3m',
	// 배치를 나누지 않고 한 번에 보낸다(13 spec의 검증 K8과 같은 이유)
	batchPerHost: 0,
	batch: largestBatch(),
};

/** P3: 순번 확인(points_check.sql)에 쓸 측정 시작 시각을 출력한다. P6: 모든 팀이 같이 쓸 첫 투표 시각. */
export function setup() {
	const startedAt = new Date().toISOString();
	console.log(`${POINT} since=${startedAt} RUN=${RUN}`);
	if (POINT === 'P8') return p8Setup(Date.now());
	const firstRoundDelay = (POINT === 'C1' ? settings.vote.firstRoundDelaySeconds : settings.firstRoundDelaySeconds) ?? 15;
	const p1tData = POINT === 'P1T' ? p1tBefore() : undefined;
	return { t0: Date.now(), startAt: Date.now() + firstRoundDelay * 1000, p1t: p1tData };
}

export function teardown(data) {
	if (POINT === 'P1T') p1tAfter(data.p1t);
}
