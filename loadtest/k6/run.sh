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

# 확장(xk6-sse)이 든 k6를 먼저 한 번 받아 둔다. 네 실행이 같은 것을 동시에 받지 않게 한다. 받기는 Grafana의 서버에서 하며 몇 분이
# 걸릴 수 있다. 받은 것은 ~/.cache/k6에 남아 다음 실행부터는 바로 쓴다(Docker로 돌리면 이 폴더를 마운트해 둔다).
# inspect는 시스템 환경 변수를 스크립트에 넘기지 않으므로 ROLE을 -e로 준다.
if ! "$K6" inspect -e ROLE=stream mixed.js >"$OUT_DIR/provision.log" 2>&1; then
	echo "k6 준비 실패 ($OUT_DIR/provision.log)"
	exit 1
fi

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
