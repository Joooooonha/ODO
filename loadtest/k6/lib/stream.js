// 연결 묶음. InternalDocs/Spec/13_LoadTest_spec.md의 "부하를 거는 방식"과 "부하 스크립트 (k6)".
// 가상 사용자 하나가 SSE 연결 하나를 든다(xk6-sse). 연결을 여는 동안 이 가상 사용자는 다른 요청을 보내지 못하므로,
// 요청은 다른 실행(흐름)이 보내고 이 실행은 연결만 든다.
// - 받은 알림의 순번(seq)이 이어지는지 본다. 빠지거나 겹치면 odo_stream_gaps를 올린다(정확성 검사, 검증 K4).
// - 받은 시각에서 알림을 만든 시각(createdAt)을 뺀 값을 전달 지연(N3)으로 남긴다. 부하 머신과 서버의 시계를 맞춰 둔다.
//   연결을 연 시각보다 먼저 만들어진 알림(다시 붙은 뒤의 따라잡기분)은 N3에 넣지 않고 odo_stream_catch_up으로 개수만 센다(PR #33 리뷰).
// - 접근 토큰이 만료되면 서버가 연결을 닫는다. 이 반복이 끝나고 다음 반복에서 갱신한 뒤 마지막 순번(Last-Event-ID)으로 다시 붙는다.
// - 연결이 열렸는지는 첫 이벤트로 안다. 서버는 연결을 열면 먼저 retry를 보내고, 확장은 그것을 빈 이벤트로 넘긴다.
//   확장의 open 이벤트는 응답 코드와 상관없이 오므로(503이어도) 쓰지 않는다.
// - 열려 있던 연결이 닫힌 뒤 다시 열리기까지의 시간을 odo_stream_reconnect로, 열리지 못한 시도를 odo_stream_connect_failures로
//   남긴다(13 spec의 "연결 지점 스크립트").

import sse from 'k6/x/sse';
import { check } from 'k6';
import { Counter, Trend } from 'k6/metrics';
import { baseUrl } from './config.js';
import { bearer, ensureLoggedIn } from './auth.js';

const received = new Counter('odo_stream_notifications');

const gaps = new Counter('odo_stream_gaps');

const resets = new Counter('odo_stream_resets');

const catchUp = new Counter('odo_stream_catch_up');

const delivery = new Trend('odo_notification_delivery', true);

const reconnect = new Trend('odo_stream_reconnect', true);

const connectFailures = new Counter('odo_stream_connect_failures');

const opens = new Counter('odo_stream_opens');

const noTags = () => undefined;

/**
 * 연결 하나를 열고, 서버가 닫을 때까지 받는다. state.lastSeq는 이 가상 사용자의 메모리에 남아 다시 붙을 때 쓴다.
 * state.closedAt은 열려 있던 연결이 닫힌 시각이다(다시 붙는 시간을 잰다).
 * tags는 지표에 붙일 태그를 돌려주는 함수다(지점별 측정의 단계). 연결이 열렸으면 true다.
 */
export function holdConnection(session, state, tags = noTags) {
	if (!ensureLoggedIn(session)) return false;
	const headers = { ...bearer(session), Accept: 'text/event-stream' };
	if (state.lastSeq !== null) headers['Last-Event-ID'] = String(state.lastSeq);
	let openedAt = Date.now();
	let opened = false;
	const response = sse.open(`${baseUrl}/api/notifications/stream`, {
		method: 'GET',
		headers,
		tags: { name: '/api/notifications/stream' },
	}, (client) => {
		client.on('event', (event) => {
			if (!opened) {
				opened = true;
				openedAt = Date.now();
				opens.add(1, tags());
				if (state.closedAt) reconnect.add(openedAt - state.closedAt, tags());
				state.closedAt = null;
			}
			if (event.name === 'reset') {
				// 너무 밀려 서버가 따라잡기를 포기했다. 화면은 목록 API로 다시 읽는다. 순번은 처음부터 다시 본다
				resets.add(1, tags());
				state.lastSeq = null;
				return;
			}
			if (event.name !== 'notification') return;
			const seq = Number(event.id);
			if (state.lastSeq !== null && seq !== state.lastSeq + 1) {
				gaps.add(1, tags());
			}
			state.lastSeq = seq;
			received.add(1, tags());
			try {
				const createdAt = Date.parse(JSON.parse(event.data).createdAt);
				if (Number.isNaN(createdAt)) return;
				if (createdAt < openedAt) catchUp.add(1, tags());
				else delivery.add(Date.now() - createdAt, tags());
			}
			catch (e) {
				// 형식이 다르면 지연만 남기지 않는다
			}
		});
	});
	check(response, { 'expected status': (r) => r && r.status === 200 });
	if (opened) {
		state.closedAt = Date.now();
	}
	else {
		connectFailures.add(1, { ...tags(), status: String(response?.status ?? 0) });
	}
	return opened;
}
