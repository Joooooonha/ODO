// 설정 읽기. InternalDocs/Spec/13_LoadTest_spec.md의 "부하 스크립트 (k6)".
// 숫자(도착률, 단계, 시간, 연결 수)는 설정 파일(config/*.json)에 두고 관측 세션이 정한다.
// 환경 변수
// - CONFIG: 설정 파일 경로. 절대 경로이거나 loadtest/k6/ 기준의 상대 경로다(기본 config/smoke.json).
// - BASE_URL: 앱 주소(설정 파일의 baseUrl보다 우선).
// - DATA_DIR: tokens.sql이 뽑은 accounts.csv와 targets.csv가 있는 폴더. 절대 경로다(기본 /data).

// open()은 이 파일(lib/) 기준으로 경로를 푼다. 상대 경로는 loadtest/k6/ 기준으로 받는다.
const configPath = __ENV.CONFIG
	? (__ENV.CONFIG.startsWith('/') ? __ENV.CONFIG : `../${__ENV.CONFIG}`)
	: '../config/smoke.json';

export const config = JSON.parse(open(configPath));

export const baseUrl = (__ENV.BASE_URL || config.baseUrl || 'http://localhost:8080').replace(/\/$/, '');

export const dataDir = (__ENV.DATA_DIR || '/data').replace(/\/$/, '');

/** "1m30s", "45s", "2m" 같은 k6 시간 문자열을 초로 바꾼다. */
export function seconds(duration) {
	let total = 0;
	const pattern = /(\d+(?:\.\d+)?)(ms|s|m|h)/g;
	let match;
	while ((match = pattern.exec(duration)) !== null) {
		const value = Number(match[1]);
		total += { ms: value / 1000, s: value, m: value * 60, h: value * 3600 }[match[2]];
	}
	return total;
}
