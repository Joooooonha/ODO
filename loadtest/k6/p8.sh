#!/bin/bash
# P8 알림 만들기와 실시간 전달 실행 하나(13_LoadTest_spec.md의 "P8 알림 만들기와 실시간 전달").
# 실행: bash p8.sh <A|B> [RUN]
# - A: 실시간 연결 없이 만들기만. B: 연결을 들고 만들기와 전달.
# - 환경 변수: PGHOST, PGPASSWORD 등 psql 접속 값, K6_OTEL_HTTP_EXPORTER_ENDPOINT, K6_OTEL_HTTP_EXPORTER_PASSWORD.
set -u
L=${1:-}; R=${2:-1}
case "$L" in
  A) STREAM=off ;;
  B) STREAM=on ;;
  *) echo "사용법: bash p8.sh <A|B> [RUN]"; exit 2 ;;
esac
H=${H:-/home/ubuntu/loadtest-data}; K=${K:-/home/ubuntu/ODO/loadtest}; D=$H/out/p8/$L
cd "$K/k6" || exit 1
for v in PGHOST PGPASSWORD K6_OTEL_HTTP_EXPORTER_ENDPOINT K6_OTEL_HTTP_EXPORTER_PASSWORD; do
  [ -n "${!v:-}" ] || { echo "환경 변수 $v 가 없다"; exit 2; }
done
grep -q "POINT === 'P8'" points.js || { echo "points.js에 P8이 없다. 브랜치를 받는다"; exit 2; }
pgrep -x k6 >/dev/null && { echo "k6가 이미 돌고 있다"; exit 2; }
[ -e "$D/points.csv" ] && { echo "$D 에 앞 실행이 있다"; exit 2; }
mkdir -p "$D"
echo "[$L] 데이터 준비 $(date -u +%H:%M:%S)"
{ psql -q -v ON_ERROR_STOP=1 -v expires_at=2026-12-11T10:00:00Z -v out_dir="$H" -f "$K/tokens.sql" &&
  cp "$H/targets.seed.csv" "$H/targets.csv" &&
  psql -q -v ON_ERROR_STOP=1 -c 'VACUUM ANALYZE refresh_token' -f "$K/stats_reset.sql"; } > "$D/prep.log" 2>&1 ||
  { echo "데이터 준비 실패"; tail -n 5 "$D/prep.log"; exit 1; }
# DB 연결 상태를 1초마다: 시각, 실행 중, 잠금 대기, 트랜잭션 안에서 쉼, 내부 잠금(LWLock) 대기, 입출력 대기
psql -At -F' ' > "$D/pg.log" 2> "$D/pg.err" <<'SQL' &
SELECT floor(extract(epoch FROM clock_timestamp()))::bigint,
       count(*) FILTER (WHERE state = 'active'),
       count(*) FILTER (WHERE state = 'active' AND wait_event_type = 'Lock'),
       count(*) FILTER (WHERE state = 'idle in transaction'),
       count(*) FILTER (WHERE state = 'active' AND wait_event_type = 'LWLock'),
       count(*) FILTER (WHERE state = 'active' AND wait_event_type = 'IO')
FROM pg_stat_activity WHERE datname = current_database() AND pid <> pg_backend_pid()
\watch 1
SQL
pg=$!
# 부하 머신의 CPU 사용률(%)과 남은 메모리(MB)를 10초마다
( while true; do t=$(date +%s); cpu=$(vmstat 9 2 | tail -n 1 | awk '{print 100-$15}')
    echo "$t $cpu $(awk '/MemAvailable/{print int($2/1024)}' /proc/meminfo 2>/dev/null || echo 0)"; sleep 1; done ) > "$D/loadgen.log" &
lg=$!
trap 'kill $pg $lg 2>/dev/null' EXIT
echo "[$L] k6 시작 $(date -u +%H:%M:%S) UTC, STREAM=$STREAM, RUN=$R"
POINT=P8 STREAM=$STREAM RUN=$R CONFIG=${CONFIG:-config/points.json} BASE_URL=${BASE_URL:-http://odostudio.site:30080} DATA_DIR=$H \
  k6 run --quiet --out "csv=$D/points.csv" --out opentelemetry points.js > "$D/points.log" 2>&1 < /dev/null &
k=$!
# setup(팀장 로그인)이 끝나면 만들기 시작 시각이 적힌다
start=""
while kill -0 $k 2>/dev/null; do
  start=$(grep -o 'P8 loadStart=[0-9]*' "$D/points.log" 2>/dev/null | head -n 1 | cut -d= -f2)
  [ -n "$start" ] && break
  sleep 2
done
[ -n "$start" ] || { echo "시작하지 못했다"; tail -n 20 "$D/points.log"; exit 1; }
start=$((start / 1000))
since=$(grep -o 'P8 since=[^ "]*' "$D/points.log" | head -n 1 | cut -d= -f2)
grep -o 'P8 STREAM=[^"]*' "$D/points.log" | head -n 1
echo "[$L] 만들기 시작 예정 $(date -u -d "@$start" +%H:%M:%S 2>/dev/null || date -u -r "$start" +%H:%M:%S) UTC"
count() { awk -F, -v m="$1" '$1==m{n+=$3} END{print n+0}' "$D/points.csv" 2>/dev/null; }
if [ "$STREAM" = on ]; then
  echo "[$L] 연결을 여는 동안에는 자동 중단이 없다. 노드 화면에 중단 표시가 나오면 Ctrl+C"
  while kill -0 $k 2>/dev/null && [ "$(date +%s)" -lt $((start - 10)) ]; do
    sleep 30
    echo "$(date -u +%H:%M:%S) 열린 연결 $(count odo_stream_opens), 연결 실패 $(count odo_stream_connect_failures), 로그인 실패 $(count odo_login_failures)"
  done
fi
while kill -0 $k 2>/dev/null && [ "$(date +%s)" -lt $((start + 15)) ]; do sleep 1; done
kill -0 $k 2>/dev/null && python3 -u watch.py "$D" --auto-stop 2>&1 | tee "$D/watch.log"
wait $k; code=$?
kill $pg $lg 2>/dev/null
echo "[$L] 끝 $(date -u +%H:%M:%S) UTC, k6 종료 코드 $code. 계산 중(몇 분 걸릴 수 있다)"
python3 - "$D" "${CONFIG:-config/points.json}" "$start" "$STREAM" > "$D/result.txt" <<'PY'
import sys
sys.path.insert(0, ".")
import analyze

d, config, start, stream = sys.argv[1], sys.argv[2], int(sys.argv[3]), sys.argv[4]
result = analyze.analyze(d, windows=analyze.load_windows(config, "P8"), start=start, point="P8")
analyze.report(result)

def rows(name, width):
    found = []
    for line in open(f"{d}/{name}"):
        parts = line.split()
        if len(parts) == width and all(p.lstrip("-").isdigit() for p in parts):
            found.append([int(p) for p in parts])
    return found

pg, loadgen = rows("pg.log", 6), rows("loadgen.log", 3)
number = analyze.number
CREATE = "POST /api/teams/{teamId}/schedules"
create_table, other_table = [], []
passed, streak = None, True
for w in result["windows"]:
    length = w["to"] - w["from"]
    low, high = start + w["from"], start + w["to"]
    api = w["apis"].get(CREATE)
    delivery = w["delivery"]
    count = api["count"] if api else 0
    failures = api["failures"] if api else 0
    p = (lambda key: number(api[key]) if api else "-")
    d_ = (lambda key: number(delivery[key]) if delivery["count"] else "-")
    create_ok = bool(api) and failures == 0 and w["dropped"] == 0 and api["p95"] is not None and api["p95"] <= 1000
    delivery_ok = delivery["count"] > 0 and delivery["p95"] <= 1000 and w["stream_gaps"] == 0
    if w["name"] != "실행 전체":
        ok = create_ok and (stream == "off" or delivery_ok)
        streak = streak and ok
        if streak:
            passed = (w["name"], (count - failures) / length, delivery["count"] / length)
    verdict = lambda ok: "-" if w["name"] == "실행 전체" else ("통과" if ok else "미달")
    create_table.append(
        f"| {w['name']} | {count} | {failures} | {(count - failures) / length:.3f} | {p('p50')} | {p('p95')} | {p('p99')} | "
        f"{w['dropped']} | {delivery['count']} | {delivery['count'] / length:.3f} | {d_('p50')} | {d_('p95')} | {d_('p99')} | "
        f"{w['stream_gaps']} | {verdict(create_ok)} | {'-' if stream == 'off' else verdict(delivery_ok)} |")
    samples = [r for r in pg if low <= r[0] < high]
    mean = lambda i: f"{sum(r[i] for r in samples) / len(samples):.2f}" if samples else "-"
    machine = [r for r in loadgen if low <= r[0] <= high - 9]  # 줄의 시각은 9초 구간의 시작
    other_table.append(
        f"| {w['name']} | {mean(1)} | {mean(2)} / {max((r[2] for r in samples), default='-')} | {mean(3)} | {mean(4)} | {mean(5)} | "
        f"{len(samples)} | {w['login_failures']} | {max((r[1] for r in machine), default='-')} | "
        f"{min((r[2] for r in machine), default='-')} |")

print(f"\n## 만들기와 전달 (STREAM={stream}, 만들기 시작 {start})")
print("| 구간 | 만들기 요청 | 실패 | 성공 RPS | p50 | p95 | p99 | 못 보낸 흐름 | 전달 표본 | 전달/초 | 전달 p50 | 전달 p95 | "
      "전달 p99 | 순번 어긋남 | 만들기 판정 | 전달 판정 |")
print("|" + "---|" * 16)
print("\n".join(create_table))
print("\n## DB와 부하 머신")
print("| 구간 | DB 실행 중 평균 | 잠금 대기 평균/최대 | tx 안에서 쉼 평균 | LWLock 평균 | IO 평균 | DB 표본 | 로그인 실패 | "
      "부하 머신 CPU 최대(%) | 부하 머신 남은 메모리 최소(MB) |")
print("|" + "---|" * 10)
print("\n".join(other_table))
if passed:
    print(f"\n합격(처음부터 이어서): {passed[0]}, 성공 만들기 {passed[1]:.3f} RPS, 전달 {passed[2]:.3f}건/초")
else:
    print("\n합격한 단계가 없다")
PY
cat "$D/result.txt"
echo "===== $L k6 출력"
grep -E 'P8 |odo_stream|odo_login_failures\.|checks_failed|dropped_iterations|aborted' "$D/points.log"
echo "===== $L 알림 순번 확인(since=$since)"
psql -v ON_ERROR_STOP=1 -v since="$since" -f "$K/points_check.sql" 2>&1 | tee "$D/check.txt"
psql -q -v ON_ERROR_STOP=1 -v out_dir="$D" -v label="p8-$L" -f "$K/stats_snapshot.sql" > "$D/stats.log" 2>&1 || echo "쿼리 통계를 남기지 못했다: $D/stats.log"
echo "[$L] 전체 끝"
