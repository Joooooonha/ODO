#!/bin/sh
# 혼합 부하를 역할별 네 실행으로 함께 띄운다. InternalDocs/Spec/13_LoadTest_spec.md의 "부하 스크립트 (k6)"의 "계정 묶기"와 "실행".
# 실행마다 가상 사용자 번호가 1부터 따로 시작해 계정이 겹치지 않는다. 하나라도 실패(합격 조건 위반 포함)로 끝나면 실패다.
#
# 실행: CONFIG=config/mixed.json BASE_URL=http://... DATA_DIR=/data OUT_DIR=/out ./run.sh [k6 run에 더 줄 인자...]
# - 인자는 네 실행 모두에 그대로 붙는다(예: --out opentelemetry). OTLP 설정은 K6_OTEL_* 환경 변수로 준다.
# - 실행마다 OUT_DIR에 요청별 기록(<역할>.csv)과 출력(<역할>.log)을 남긴다.
# - K6로 k6 실행 파일을 바꿀 수 있다(기본 k6).

set -u
cd "$(dirname "$0")" || exit 1

OUT_DIR=${OUT_DIR:-./out}
K6=${K6:-k6}
mkdir -p "$OUT_DIR"

pids=""
for role in individual group manager stream; do
	ROLE=$role "$K6" run --quiet --out "csv=$OUT_DIR/$role.csv" "$@" mixed.js >"$OUT_DIR/$role.log" 2>&1 &
	pids="$pids $role:$!"
done

status=0
for entry in $pids; do
	role=${entry%%:*}
	pid=${entry#*:}
	if wait "$pid"; then
		echo "$role: 통과"
	else
		echo "$role: 실패 ($OUT_DIR/$role.log)"
		status=1
	fi
done
exit $status
