// API 호출. InternalDocs/Spec/13_LoadTest_spec.md의 "부하 스크립트 (k6)".
// 요청마다 name 태그를 경로 틀(예: /api/teams/{teamId})로 붙인다. 실제 주소(url)는 지표에 넣지 않으므로(options.systemTags)
// 팀이나 영상마다 시계열이 생기지 않는다("결과 보내기 규칙").
// 응답 코드는 모두 같은 이름의 check('expected status')로 확인한다. check 이름마다 시계열이 생기므로 하나로 둔다.

import http from 'k6/http';
import { check } from 'k6';
import { baseUrl } from './config.js';
import { bearer } from './auth.js';

/** 한 요청. path는 실제 경로, name은 경로 틀이다. */
export function request(session, method, name, path, body, expected = 200) {
	const params = {
		headers: { ...bearer(session), 'Content-Type': 'application/json' },
		tags: { name },
		responseCallback: http.expectedStatuses(expected),
	};
	const res = http.request(method, `${baseUrl}${path}`, body === undefined ? null : JSON.stringify(body), params);
	check(res, { 'expected status': (r) => r.status === expected });
	return res;
}

/**
 * 같은 요청을 여러 계정이 동시에 보낸다(단체 연습). items마다 { session, path, body }.
 * k6는 기본으로 한 배치를 호스트당 6개씩 나눠 보내므로 mixed.js가 batchPerHost를 0으로 둔다(PR #33 리뷰, 검증 K8).
 */
export function batch(method, name, items, expected = 200) {
	return batchMixed(items.map((item) => ({ ...item, method, name, expected })));
}

/**
 * 서로 다른 요청을 한 배치로 동시에 보낸다(지점별 측정 P1의 재생 수와 시청 확인, P6의 여러 일정 투표).
 * items마다 { session, method, name, path, body, expected }.
 */
export function batchMixed(items) {
	const requests = items.map(({ session, method, name, path, body, expected = 200 }) => ({
		method,
		url: `${baseUrl}${path}`,
		body: body === undefined ? null : JSON.stringify(body),
		params: {
			headers: { ...bearer(session), 'Content-Type': 'application/json' },
			tags: { name },
			responseCallback: http.expectedStatuses(expected),
		},
	}));
	const responses = http.batch(requests);
	responses.forEach((res, i) => {
		const expected = items[i].expected ?? 200;
		check(res, { 'expected status': (r) => r.status === expected });
	});
	return responses;
}

export function json(res) {
	try {
		return res.json();
	}
	catch (e) {
		return null;
	}
}

/** 흐름이 부르는 API의 경로 틀. 지표의 name 태그와 검증(K5, K7)이 같은 이름을 쓴다. */
export const NAMES = {
	me: '/api/me',
	home: '/api/home',
	team: '/api/teams/{teamId}',
	unseen: '/api/notifications/unseen',
	notifications: '/api/notifications',
	opened: '/api/notifications/opened',
	schedules: '/api/teams/{teamId}/schedules',
	schedule: '/api/schedules/{scheduleId}',
	participants: '/api/schedules/{scheduleId}/participants',
	videos: '/api/performances/{performanceId}/practice-videos',
	video: '/api/practice-videos/{id}',
	view: '/api/practice-videos/{id}/views/me',
	play: '/api/practice-videos/{id}/plays',
	threads: '/api/practice-videos/{id}/threads',
	reply: '/api/practice-video-threads/{threadId}/comments',
	vote: '/api/schedules/{scheduleId}/votes',
	voteResult: '/api/vote-requests/{requestId}',
	uploadCompletion: '/api/practice-videos/{id}/upload-completion',
	storageUpload: 'storage-upload',
};
