"use k6 = 2.3.0";
// 혼합 부하. InternalDocs/Spec/13_LoadTest_spec.md의 "혼합 부하의 모양"과 "부하 스크립트 (k6)".
// 역할(ROLE)마다 따로 띄운다(run.sh가 네 역할을 함께 띄운다). 실행마다 가상 사용자 번호가 1부터 따로 시작해 계정이 겹치지 않는다.
// - individual: 개인 연습(F1), 확인(F2), 투표(F3). 도착률 방식.
// - group: 단체 연습(F1). 가상 사용자 하나가 팀 하나를 맡아 팀원 모두의 요청을 동시에 보낸다. 도착률 방식.
// - manager: 관리(F4). 연결 팀의 팀장이 일정을 만들고 고치고 영상을 올린다.
// - stream: 연결 묶음. 연결 팀의 팀원이 SSE 연결을 든다.
// 모든 역할은 먼저 준비 구간(prep)에서 자기 계정으로 첫 로그인을 나눠 한다. 준비 구간은 결과에서 scenario 태그로 뺀다.
//
// 도착률: 설정의 flows.requestsPerSecond(전체 초당 요청의 단계)를 흐름 수로 바꾼다. 흐름 하나의 평균 요청 수는
// 주간 흐름 횟수(flows.weeklyCounts)와 흐름별 요청 수(F1 31, F2 6, F3 5)에서 구한다(spec: 주간 202.5회 ÷ 19.5회 ≈ 10.4).
// 흐름별 요청 수는 lib/flows.js가 실제로 보내는 수와 같아야 한다. 다르면 설정보다 많거나 적은 요청이 걸린다.
//
// 맨 위의 "use k6 = 2.3.0"은 SSE 확장(xk6-sse v0.2.0)을 붙여 받는 k6를 2.3.0으로 고정한다. k6 2.4.0에서는 sse.open의 콜백이
// 빈 객체를 받아 client.on이 없다(xk6-sse 이슈 #90). 확장이 고쳐지면 지운다.

import exec from 'k6/execution';
import { sleep } from 'k6';
import { config, seconds } from './lib/config.js';
import { groupTeams, individualAccounts, managerAccounts, requireListSize, slotOf, streamAccounts, teams } from './lib/data.js';
import { ensureLoggedIn, newSession } from './lib/auth.js';
import { checkUpdates, manageSchedule, practice, uploadVideo, vote } from './lib/flows.js';
import { holdConnection } from './lib/stream.js';

const ROLE = __ENV.ROLE;
const ROLES = ['individual', 'group', 'manager', 'stream'];
if (!ROLES.includes(ROLE)) {
	throw new Error(`ROLE은 ${ROLES.join(', ')} 중 하나다: ${ROLE}`);
}

const REQUESTS_PER_FLOW = { groupPractice: 31, individualPractice: 31, check: 6, vote: 5 };

const weekly = config.flows.weeklyCounts;
const weeklyFlows = Object.values(weekly).reduce((a, b) => a + b, 0);
const requestsPerFlow = Object.entries(weekly).reduce((sum, [flow, count]) => sum + REQUESTS_PER_FLOW[flow] * count, 0)
	/ weeklyFlows;

const prepSeconds = seconds(config.prep.duration);
const loadStages = config.flows.requestsPerSecond;
const loadSeconds = loadStages.reduce((sum, stage) => sum + seconds(stage.duration), 0);
const mainStart = `${prepSeconds}s`;

/** 단체 연습 팀의 평균 인원. 팀 하나의 반복이 팀원 수만큼의 흐름이다. */
function averageGroupTeamSize() {
	if (groupTeams.length === 0) return 1;
	let total = 0;
	for (let i = 0; i < groupTeams.length; i++) total += teams[groupTeams[i]].members.length;
	return total / groupTeams.length;
}

/** 전체 초당 요청의 단계를 이 역할의 분당 반복 수 단계로 바꾼다. share는 이 역할이 맡는 흐름의 몫(반복 하나당 흐름 수로 나눈 것)이다. */
function iterationStages(share) {
	return loadStages.map((stage) => ({
		duration: stage.duration,
		target: Math.round((stage.target / requestsPerFlow) * share * 60),
	}));
}

const vusConfig = config.vus ?? {};

/** 가장 큰 단체 연습 팀의 인원. 배치 하나에 그만큼을 한 번에 보낸다. */
function largestGroupTeamSize() {
	let largest = 1;
	for (let i = 0; i < groupTeams.length; i++) largest = Math.max(largest, teams[groupTeams[i]].members.length);
	return largest;
}

function scenarios() {
	// 준비 구간은 본 구간이 시작하기 전에 끝나게 둔다(maxDuration, gracefulStop 0). 겹치면 k6가 두 구간의 가상 사용자를 따로 두어
	// 번호가 목록보다 커진다. 겹치지 않으면 본 구간이 준비 구간의 가상 사용자(로그인을 마친)를 그대로 이어 쓴다.
	const prep = (vus) => ({
		executor: 'per-vu-iterations',
		vus,
		iterations: 1,
		maxDuration: `${prepSeconds}s`,
		gracefulStop: '0s',
		exec: 'prepare',
	});
	if (ROLE === 'individual') {
		const share = (weekly.individualPractice + weekly.check + weekly.vote) / weeklyFlows;
		const stages = iterationStages(share);
		const vus = vusConfig.individual;
		requireListSize(individualAccounts, '개인 흐름', vus);
		return {
			prep: prep(vus),
			flows: {
				executor: 'ramping-arrival-rate', startTime: mainStart, timeUnit: '1m',
				startRate: 0, stages, preAllocatedVUs: vus, maxVUs: vus, exec: 'individualFlow',
			},
		};
	}
	if (ROLE === 'group') {
		const share = weekly.groupPractice / weeklyFlows / averageGroupTeamSize();
		const stages = iterationStages(share);
		const vus = vusConfig.group;
		requireListSize(groupTeams, '단체 연습', vus);
		return {
			prep: prep(vus),
			group: {
				executor: 'ramping-arrival-rate', startTime: mainStart, timeUnit: '1m',
				startRate: 0, stages, preAllocatedVUs: vus, maxVUs: vus, exec: 'groupPractice',
			},
		};
	}
	if (ROLE === 'manager') {
		const vus = config.manager.vus;
		requireListSize(managerAccounts, '관리', vus);
		return {
			prep: prep(vus),
			manage: {
				executor: 'constant-arrival-rate', startTime: mainStart, timeUnit: '1m',
				rate: config.manager.flowsPerMinute, duration: `${loadSeconds}s`,
				preAllocatedVUs: vus, maxVUs: vus, exec: 'manage',
			},
		};
	}
	const connections = config.stream.connections;
	requireListSize(streamAccounts, '연결', connections);
	return {
		// 연결은 준비 구간부터 열어 측정 내내 든다
		stream: {
			executor: 'constant-vus', vus: connections, duration: `${prepSeconds + loadSeconds}s`,
			gracefulStop: '5s', exec: 'stream',
		},
	};
}

const common = {
	checks: ['rate==1'],
	odo_login_failures: ['count==0'],
};
const byRole = {
	individual: { dropped_iterations: ['count==0'] },
	group: { dropped_iterations: ['count==0'] },
	manager: { dropped_iterations: ['count==0'] },
	stream: { odo_stream_gaps: ['count==0'], odo_stream_notifications: ['count>0'] },
};
const thresholds = { ...common, ...byRole[ROLE] };
if (ROLE === 'individual' && config.auth?.refreshEverySeconds) {
	// 검증(K3): 다시 갱신하는 간격을 줄였을 때 같은 가상 사용자가 두 번 이상 갱신해도 된다
	thresholds.odo_relogins = ['count>0'];
}

export const options = {
	scenarios: scenarios(),
	thresholds,
	// 실제 주소(url)와 기타 태그는 지표에 넣지 않는다. 팀이나 영상마다 시계열이 생기지 않게 한다(13 spec의 "결과 보내기 규칙")
	systemTags: ['status', 'method', 'name', 'scenario', 'expected_response', 'check', 'error_code'],
	tags: { role: ROLE },
	// 단체 연습의 배치를 나누지 않고 한 번에 보낸다. k6 기본값은 호스트당 6개, 배치당 20개다(PR #33 리뷰)
	batchPerHost: 0,
	batch: largestGroupTeamSize(),
	discardResponseBodies: false,
};

// 검증(K8): 단체 연습의 배치를 나누지 않고 한 번에 보내는 설정인지 시작할 때 확인한다. 아니면 팀원 15명의 요청이 6개씩 차례로 나가
// 재생 수 몰림(V2)이 실제보다 약해진다. 이 설정이 실제로 동시에 보낸다는 것은 PR #33 리뷰에서 k6 2.3.0으로 확인했다(13 spec).
if (ROLE === 'group' && (options.batchPerHost !== 0 || options.batch < largestGroupTeamSize())) {
	throw new Error(`단체 연습의 배치 설정이 맞지 않다: batchPerHost=${options.batchPerHost}(0이어야 함), batch=${options.batch}(${largestGroupTeamSize()} 이상이어야 함)`);
}

// 가상 사용자마다의 상태. 이 가상 사용자의 메모리에만 있다.
let mine = null;

function sessionOf(teamIndex, memberIndex) {
	const member = teams[teamIndex].members[memberIndex];
	return newSession(member.accountId, member.refreshToken);
}

/** 이 가상 사용자가 맡은 것(계정이나 팀)을 처음 한 번 정한다. */
function assigned() {
	if (mine) return mine;
	if (ROLE === 'group') {
		const teamIndex = slotOf(groupTeams, '단체 연습');
		const team = teams[teamIndex];
		mine = { team, sessions: team.members.map((member, i) => sessionOf(teamIndex, i)) };
	}
	else {
		const list = { individual: individualAccounts, manager: managerAccounts, stream: streamAccounts }[ROLE];
		const slot = slotOf(list, ROLE);
		mine = { team: teams[slot.teamIndex], sessions: [sessionOf(slot.teamIndex, slot.memberIndex)], lastSeq: null };
	}
	return mine;
}

/** 준비: 시작을 흩뜨린 뒤 맡은 계정으로 첫 로그인을 한다. */
export function prepare() {
	// 준비 구간 안에 끝나도록 앞 70%에 흩뜨린다
	sleep(Math.random() * prepSeconds * 0.7);
	assigned().sessions.forEach((session) => ensureLoggedIn(session));
}

export function individualFlow() {
	const { team, sessions } = assigned();
	const session = sessions[0];
	if (!ensureLoggedIn(session)) return;
	const roll = Math.random() * (weekly.individualPractice + weekly.check + weekly.vote);
	if (roll < weekly.individualPractice) practice([session], team);
	else if (roll < weekly.individualPractice + weekly.check) checkUpdates(session, team);
	else vote(session, team);
}

export function groupPractice() {
	const { team, sessions } = assigned();
	const ready = sessions.filter((session) => ensureLoggedIn(session));
	if (ready.length > 0) practice(ready, team);
}

export function manage() {
	const { team, sessions } = assigned();
	const session = sessions[0];
	if (!ensureLoggedIn(session)) return;
	manageSchedule(session, team);
	if (config.upload?.enabled) uploadVideo(session, team);
}

export function stream() {
	const state = assigned();
	holdConnection(state.sessions[0], state);
	if (exec.scenario.progress < 1) sleep(0.5);
}
