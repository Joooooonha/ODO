// 연결 묶음. InternalDocs/Spec/13_LoadTest_spec.md의 "부하를 거는 방식"과 "부하 스크립트 (k6)".
// 가상 사용자 하나가 SSE 연결 하나를 든다(xk6-sse). 연결을 여는 동안 이 가상 사용자는 다른 요청을 보내지 못하므로,
// 요청은 다른 실행(흐름)이 보내고 이 실행은 연결만 든다.
// - 받은 알림의 순번(seq)이 이어지는지 본다. 빠지거나 겹치면 odo_stream_gaps를 올린다(정확성 검사, 검증 K4).
// - 받은 시각에서 알림을 만든 시각(createdAt)을 뺀 값을 전달 지연(N3)으로 남긴다. 부하 머신과 서버의 시계를 맞춰 둔다.
//   연결을 연 시각보다 먼저 만들어진 알림(다시 붙은 뒤의 따라잡기분)은 N3에 넣지 않고 odo_stream_catch_up으로 개수만 센다(PR #33 리뷰).
// - 접근 토큰이 만료되면 서버가 연결을 닫는다. 이 반복이 끝나고 다음 반복에서 갱신한 뒤 마지막 순번(Last-Event-ID)으로 다시 붙는다.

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

/** 연결 하나를 열고, 서버가 닫을 때까지 받는다. state.lastSeq는 이 가상 사용자의 메모리에 남아 다시 붙을 때 쓴다. */
export function holdConnection(session, state) {
	if (!ensureLoggedIn(session)) return;
	const headers = { ...bearer(session), Accept: 'text/event-stream' };
	if (state.lastSeq !== null) headers['Last-Event-ID'] = String(state.lastSeq);
	const openedAt = Date.now();
	const response = sse.open(`${baseUrl}/api/notifications/stream`, {
		method: 'GET',
		headers,
		tags: { name: '/api/notifications/stream' },
	}, (client) => {
		client.on('event', (event) => {
			if (event.name === 'reset') {
				// 너무 밀려 서버가 따라잡기를 포기했다. 화면은 목록 API로 다시 읽는다. 순번은 처음부터 다시 본다
				resets.add(1);
				state.lastSeq = null;
				return;
			}
			if (event.name !== 'notification') return;
			const seq = Number(event.id);
			if (state.lastSeq !== null && seq !== state.lastSeq + 1) {
				gaps.add(1);
			}
			state.lastSeq = seq;
			received.add(1);
			try {
				const createdAt = Date.parse(JSON.parse(event.data).createdAt);
				if (Number.isNaN(createdAt)) return;
				if (createdAt < openedAt) catchUp.add(1);
				else delivery.add(Date.now() - createdAt);
			}
			catch (e) {
				// 형식이 다르면 지연만 남기지 않는다
			}
		});
	});
	check(response, { 'expected status': (r) => r && r.status === 200 });
}
