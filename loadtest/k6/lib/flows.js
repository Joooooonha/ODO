// 흐름 F1~F4. InternalDocs/Spec/13_LoadTest_spec.md의 "사용자 흐름"과 "부하를 거는 방식".
// 요청 사이의 생각 시간은 설정의 thinkSeconds(기본 1~5초)다. 한 흐름의 요청 수는 spec의 표와 같다.
// - F1 연습: 앱 열기 4회(내 정보, 첫 화면, 팀, 새 알림 표시) + 영상 목록 3회 + 영상 4개 × (상세, 시청 확인, 재생 수 3회) + 코멘트 목록 3회 + 코멘트 작성 1회 = 31회
// - F2 확인: 첫 화면, 새 알림 표시, 알림 목록, 알림함 열기, 일정 목록, 일정 상세 = 6회
// 흐름별 요청 수를 바꾸면 mixed.js의 REQUESTS_PER_FLOW도 같이 바꾼다(도착률 계산).
// - F3 투표: 일정 상세, 투표, 결과 조회 3회 = 5회
// - F4 관리: 일정 만들기, 일정 수정, 영상 올리기(작은 파일)

import http from 'k6/http';
import { check, sleep } from 'k6';
import { config } from './config.js';
import { NAMES, batch, json, request } from './api.js';

function think() {
	const [min, max] = config.thinkSeconds ?? [1, 5];
	sleep(min + Math.random() * (max - min));
}

function pick(list) {
	return list[Math.floor(Math.random() * list.length)];
}

/** 겹치지 않게 count개를 고른다. 모자라면 겹쳐서 채운다. */
function pickMany(list, count) {
	const shuffled = [...list].sort(() => Math.random() - 0.5);
	const result = [];
	for (let i = 0; i < count; i++) result.push(shuffled[i % shuffled.length]);
	return result;
}

/** 영상이 있는 공연 하나. */
function performanceWithVideos(team) {
	return pick(team.performances.filter((performance) => performance.videos.length > 0));
}

/** 연습(F1)의 계획. 단체 연습은 팀원 모두가 같은 계획(같은 공연, 같은 영상)을 따른다. */
function practicePlan(team) {
	const performance = performanceWithVideos(team);
	return { performance, videos: pickMany(performance.videos, 4) };
}

/**
 * 연습(F1). sessions가 여럿이면 단체 연습이다. 단계마다 팀원 모두의 요청을 동시에 보낸다.
 * 코멘트 작성은 두 번에 한 번 새 스레드를 열고, 아니면 코멘트 목록에서 본 스레드에 답한다.
 */
export function practice(sessions, team) {
	const plan = practicePlan(team);
	const all = (name, method, pathOf, bodyOf, expected) => batch(method, name,
		sessions.map((session) => ({ session, path: pathOf(session), body: bodyOf ? bodyOf(session) : undefined })), expected);

	all(NAMES.me, 'GET', () => '/api/me');
	think();
	all(NAMES.home, 'GET', () => '/api/home');
	think();
	all(NAMES.team, 'GET', () => `/api/teams/${team.id}`);
	think();
	all(NAMES.unseen, 'GET', () => '/api/notifications/unseen');
	think();
	for (let i = 0; i < 3; i++) {
		all(NAMES.videos, 'GET', () => `/api/performances/${plan.performance.id}/practice-videos`);
		think();
	}
	const threadsSeen = [];
	plan.videos.forEach((videoId, index) => {
		all(NAMES.video, 'GET', () => `/api/practice-videos/${videoId}`);
		think();
		all(NAMES.view, 'PUT', () => `/api/practice-videos/${videoId}/views/me`, undefined, 204);
		for (let play = 0; play < 3; play++) {
			think();
			all(NAMES.play, 'POST', () => `/api/practice-videos/${videoId}/plays`, undefined, 204);
		}
		think();
		if (index < 3) {
			const responses = all(NAMES.threads, 'GET', () => `/api/practice-videos/${videoId}/threads`);
			const threads = json(responses[0]) ?? [];
			threads.forEach((thread) => threadsSeen.push(thread.id));
			think();
		}
	});
	if (threadsSeen.length > 0 && Math.random() < 0.5) {
		const threadId = pick(threadsSeen);
		all(NAMES.reply, 'POST', () => `/api/practice-video-threads/${threadId}/comments`,
			() => ({ content: '측정 답글' }), 201);
	}
	else {
		const videoId = pick(plan.videos);
		all(NAMES.threads, 'POST', () => `/api/practice-videos/${videoId}/threads`,
			() => ({ positionSeconds: Math.floor(Math.random() * 180), content: '측정 코멘트' }), 201);
	}
}

/** 일정 상세에 쓸 일정. 일정 목록에서 본 것이 있으면 그중 하나, 없으면 투표가 열린 일정이다. */
function scheduleToOpen(listBody, team) {
	const items = listBody?.items ?? [];
	if (items.length > 0) return pick(items).id;
	return pick(team.openSchedules);
}

/** 확인(F2). */
export function checkUpdates(session, team) {
	request(session, 'GET', NAMES.home, '/api/home');
	think();
	request(session, 'GET', NAMES.unseen, '/api/notifications/unseen');
	think();
	const page = json(request(session, 'GET', NAMES.notifications, '/api/notifications'));
	think();
	const latestSeq = page?.items?.length > 0 ? page.items[0].seq : 0;
	request(session, 'PUT', NAMES.opened, '/api/notifications/opened', { seq: latestSeq }, 204);
	think();
	const schedules = json(request(session, 'GET', NAMES.schedules, `/api/teams/${team.id}/schedules`));
	think();
	request(session, 'GET', NAMES.schedule, `/api/schedules/${scheduleToOpen(schedules, team)}`);
}

/** 투표(F3). 투표가 열린 일정에 투표하고 결과를 세 번 본다. */
export function vote(session, team) {
	const scheduleId = pick(team.openSchedules);
	request(session, 'GET', NAMES.schedule, `/api/schedules/${scheduleId}`);
	think();
	const accepted = json(request(session, 'POST', NAMES.vote, `/api/schedules/${scheduleId}/votes`,
		{ choice: Math.random() < 0.7 ? 'YES' : 'NO' }, 202));
	for (let i = 0; i < 3; i++) {
		think();
		if (accepted?.requestId) {
			request(session, 'GET', NAMES.voteResult, `/api/vote-requests/${accepted.requestId}`);
		}
	}
}

/** hours 뒤의 시각. 일정의 시작과 마감은 10분 단위여야 해서 10분으로 자른다. */
function isoAfter(hours) {
	const tenMinutes = 10 * 60 * 1000;
	const at = Date.now() + hours * 3600 * 1000;
	return new Date(Math.floor(at / tenMinutes) * tenMinutes).toISOString();
}

/** 관리(F4)의 일정 만들기와 수정. 투표를 여는 일정이라 팀원 모두(선택 참여)에게 알림이 간다. */
export function manageSchedule(session, team, { think: pause = true } = {}) {
	const body = {
		title: '측정 일정',
		startAt: isoAfter(72),
		durationMinutes: 120,
		practiceRoomId: null,
		memo: null,
		votingEnabled: true,
		voteDeadline: isoAfter(48),
		capacity: null,
		requiredAccountIds: [],
	};
	const created = json(request(session, 'POST', NAMES.schedules, `/api/teams/${team.id}/schedules`, body, 201));
	if (!created?.id) return;
	if (pause) think();
	request(session, 'PUT', NAMES.schedule, `/api/schedules/${created.id}`, {
		title: '측정 일정 (수정)',
		startAt: body.startAt,
		durationMinutes: body.durationMinutes,
		practiceRoomId: null,
		memo: '수정',
		voteDeadline: body.voteDeadline,
		capacity: null,
	});
}

/**
 * 관리(F4)의 영상 올리기. 기준선(S0)은 think: false로 생각 시간 없이 부른다. 팀장이 담당인 곡(공연의 첫 곡)에 작은 파일을 올린다.
 * 서명된 주소로 저장소에 직접 올린 뒤 완료를 알린다. 로컬 검증에서는 저장소 주소의 호스트를 설정(upload.rewriteHost)으로 바꾼다.
 */
export function uploadVideo(session, team, { think: pause = true } = {}) {
	const performance = pick(team.performances.filter((p) => p.songs.length > 0));
	const size = config.upload?.fileSize ?? 1024;
	const started = json(request(session, 'POST', NAMES.videos, `/api/performances/${performance.id}/practice-videos`, {
		songId: performance.songs[0],
		title: '측정 영상',
		description: null,
		fileSize: size,
		contentType: 'video/mp4',
	}, 201));
	if (!started?.upload) return;
	let url = started.upload.url;
	const rewrite = config.upload?.rewriteHost;
	if (rewrite) url = url.replace(rewrite.from, rewrite.to);
	const res = http.put(url, 'x'.repeat(size), {
		headers: started.upload.headers ?? {},
		tags: { name: NAMES.storageUpload },
	});
	check(res, { 'expected status': (r) => r.status === 200 });
	if (pause) think();
	request(session, 'POST', NAMES.uploadCompletion, `/api/practice-videos/${started.video.id}/upload-completion`);
}
