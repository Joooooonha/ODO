#!/usr/bin/env python3
"""k6 요청별 기록(CSV)으로 판정 기준을 계산한다. InternalDocs/Spec/13_LoadTest_spec.md의 "판정 기준"과 "분석 스크립트".

실행: python3 analyze.py <OUT_DIR> [--config <설정 파일>] [--start <부하 시작 시각(초)>] [--baseline | --point <지점>]
- OUT_DIR에는 run.sh가 남긴 individual, group, manager, stream의 .csv(또는 .csv.gz)가 있다. --baseline이면 baseline만 읽는다.
- --point면 points만 읽고, 구간은 설정 파일의 points.<지점>.windows를 쓴다(13 spec의 "밤 측정"의 "지점 분석").
- 구간은 설정 파일의 analysis.windows에 {"name", "rule", "from", "to"}로 적는다. 없으면 준비를 뺀 전체를 판정 없이 계산한다.
- 끝나는 코드: 0 계산 완료, 1 steady나 peak 구간이 실패 또는 무효, 2 입력 오류.
"""

import argparse
import csv
import gzip
import json
import re
import sys
from array import array
from pathlib import Path

ROLES = ("individual", "group", "manager", "stream")
LOAD_ROLES = ("individual", "group", "manager")
RULES = ("steady", "peak", "limit", "record")

# 사용자 행동 묶음. A 화면 열기, B 누르고 기다리기, C 뒤에서 처리
GROUPS = {
    ("GET", "/api/home"): "A",
    ("GET", "/api/schedules/{scheduleId}"): "A",
    ("GET", "/api/teams/{teamId}/schedules"): "A",
    ("GET", "/api/notifications"): "A",
    ("GET", "/api/practice-videos/{id}"): "A",
    ("GET", "/api/performances/{performanceId}/practice-videos"): "A",
    ("GET", "/api/practice-videos/{id}/threads"): "A",
    ("GET", "/api/vote-requests/{requestId}"): "A",
    ("GET", "/api/me"): "A",
    ("GET", "/api/teams/{teamId}"): "A",
    ("POST", "/api/schedules/{scheduleId}/votes"): "B",
    ("POST", "/api/practice-videos/{id}/threads"): "B",
    ("POST", "/api/practice-video-threads/{threadId}/comments"): "B",
    ("POST", "/api/teams/{teamId}/schedules"): "B",
    ("PUT", "/api/schedules/{scheduleId}"): "B",
    ("POST", "/api/performances/{performanceId}/practice-videos"): "B",
    ("POST", "/api/practice-videos/{id}/upload-completion"): "B",
    ("POST", "/api/practice-videos/{id}/plays"): "C",
    ("GET", "/api/notifications/unseen"): "C",
    ("PUT", "/api/practice-videos/{id}/views/me"): "C",
    ("PUT", "/api/notifications/opened"): "C",
}
# 판정에서 빼고 따로 세는 요청
EXCLUDED = ("/api/auth/refresh", "storage-upload", "/api/notifications/stream")
# 지점별 측정에서만 더 뺀다. P6이 정원을 확인하려고 부르며 요청 구성에는 없다
POINT_EXCLUDED = EXCLUDED + ("/api/schedules/{scheduleId}/participants",)
COUNTERS = {"dropped_iterations": "dropped", "odo_login_failures": "login_failures", "odo_stream_gaps": "stream_gaps"}
DELIVERY = "odo_notification_delivery"
REQUEST = "http_req_duration"  # 요청 하나에 한 줄

STEADY_P95_MS = 280
STEADY_P99_MS = 730
STEADY_FAILURE_RATE = 0.001  # 이 값 미만이어야 한다
PEAK_P95_MS = 1000
DELIVERY_P95_MS = 900
COLLAPSE_FAILURE_RATE = 0.01  # 전체 요청에서 이 값 이상이면 무너짐
COLLAPSE_P95_MS = 1000
COLLAPSE_MIN_SAMPLES = 100


class InputError(Exception):
    pass


class Samples:
    """읽은 값. 본 측정의 요청은 수백만 건이라 시각, 시간, 실패를 배열로 둔다."""

    def __init__(self, excluded=EXCLUDED):
        self.excluded = excluded
        self.requests = {}  # (method, name) -> (시각, 응답 시간, 실패)
        self.delivery = (array("q"), array("d"))
        self.counters = {field: [] for field in COUNTERS.values()}  # [(시각, 값)]
        self.load_start = None

    def add_request(self, api, timestamp, millis, failed):
        columns = self.requests.get(api)
        if columns is None:
            columns = self.requests[api] = (array("q"), array("d"), array("b"))
        columns[0].append(timestamp)
        columns[1].append(millis)
        columns[2].append(failed)


def find_file(out_dir, role):
    for name in (f"{role}.csv", f"{role}.csv.gz"):
        path = out_dir / name
        if path.exists():
            return path
    raise InputError(f"{out_dir}에 {role}.csv가 없다")


def read_file(path, samples, starts_load, only_scenario):
    opener = gzip.open if path.suffix == ".gz" else open
    with opener(path, "rt", newline="", encoding="utf-8") as f:
        reader = csv.reader(f)
        header = next(reader, None)
        try:
            columns = [header.index(c) for c in ("metric_name", "timestamp", "metric_value", "method", "name", "scenario", "status")]
        except (AttributeError, ValueError):
            raise InputError(f"{path}: k6의 CSV 머리줄이 아니다")
        metric_at, time_at, value_at, method_at, name_at, scenario_at, status_at = columns
        for row in reader:
            metric = row[metric_at]
            if metric != REQUEST and metric != DELIVERY and metric not in COUNTERS:
                continue
            scenario = row[scenario_at]
            if scenario == "prep" or (only_scenario and scenario != only_scenario):
                continue
            timestamp = int(float(row[time_at]))
            value = float(row[value_at])
            if metric == REQUEST:
                name = row[name_at]
                api = (row[method_at], name)
                if name not in samples.excluded and api not in GROUPS:
                    raise InputError(f"묶음에 없는 API: {api[0]} {api[1]} ({path.name})")
                status = int(row[status_at] or 0)
                samples.add_request(api, timestamp, value, status == 0 or status >= 400)
                if starts_load and (samples.load_start is None or timestamp < samples.load_start):
                    samples.load_start = timestamp
            elif metric == DELIVERY:
                samples.delivery[0].append(timestamp)
                samples.delivery[1].append(value)
            else:
                samples.counters[COUNTERS[metric]].append((timestamp, value))


def read(out_dir, baseline, point=False):
    samples = Samples(POINT_EXCLUDED if point else EXCLUDED)
    roles = ("baseline",) if baseline else ("points",) if point else ROLES
    paths = {role: find_file(out_dir, role) for role in roles}
    for role, path in paths.items():
        read_file(path, samples, baseline or point or role in LOAD_ROLES, "baseline" if baseline else None)
    return samples


def percentile(ordered, q):
    """k6처럼 두 값 사이를 선형 보간한다. ordered는 오름차순이다."""
    if not ordered:
        return None
    position = (len(ordered) - 1) * q / 100
    low = int(position)
    high = min(low + 1, len(ordered) - 1)
    return ordered[low] + (ordered[high] - ordered[low]) * (position - low)


def distribution(values):
    ordered = sorted(values)
    return {f"p{q}": percentile(ordered, q) for q in (50, 95, 99)}


def seconds(duration):
    """"1m30s", "45s", "2m" 같은 k6 시간 문자열을 초로 바꾼다(lib/config.js와 같다)."""
    parts = re.findall(r"(\d+(?:\.\d+)?)(ms|s|m|h)", str(duration))
    if not parts or "".join(number + unit for number, unit in parts) != str(duration):
        raise InputError(f"시간을 읽을 수 없다: {duration}")
    units = {"ms": 0.001, "s": 1, "m": 60, "h": 3600}
    return sum(float(number) * units[unit] for number, unit in parts)


def parse_windows(windows):
    parsed = []
    for window in windows:
        try:
            name, rule, start, end = window["name"], window["rule"], window["from"], window["to"]
        except (KeyError, TypeError):
            raise InputError(f"구간에는 name, rule, from, to가 있어야 한다: {window}")
        if rule not in RULES:
            raise InputError(f"rule은 {', '.join(RULES)} 중 하나다: {rule}")
        start, end = seconds(start), seconds(end)
        if end <= start:
            raise InputError(f"{name}: to가 from보다 뒤여야 한다")
        parsed.append((name, rule, start, end))
    return parsed


def whole_load(samples, start):
    last = max((max(columns[0]) for columns in samples.requests.values()), default=start)
    return [("전체", "record", 0, last - start + 1)]


def api_result(group, durations, failures, count):
    return {
        "group": group,
        "count": count,
        "failures": failures,
        "failure_rate": failures / count,
        **distribution(durations),  # 성공한 요청만. 연결 실패는 시간이 0에 가까워 섞으면 좋아 보인다
        "passed": None,
    }


def over(value, limit):
    return value is not None and value > limit


def api_problems(rule, label, api):
    problems = []
    waited = api["group"] in ("A", "B")
    if rule == "peak":
        if api["failures"]:
            problems.append(f"{label}: 실패 {api['failures']}건")
        if waited and over(api["p95"], PEAK_P95_MS):
            problems.append(f"{label}: p95 {api['p95']:.3f}ms > {PEAK_P95_MS}ms")
        return problems
    if api["failure_rate"] >= STEADY_FAILURE_RATE:
        problems.append(f"{label}: 실패율 {api['failure_rate']:.4%} (0.1% 미만이어야 함)")
    if waited and over(api["p95"], STEADY_P95_MS):
        problems.append(f"{label}: p95 {api['p95']:.3f}ms > {STEADY_P95_MS}ms")
    if waited and over(api["p99"], STEADY_P99_MS):
        problems.append(f"{label}: p99 {api['p99']:.3f}ms > {STEADY_P99_MS}ms")
    return problems


def collapsed(apis):
    total = sum(api["count"] for api in apis.values())
    failures = sum(api["failures"] for api in apis.values())
    if total and failures / total >= COLLAPSE_FAILURE_RATE:
        return True
    return any(
        api["group"] in ("A", "B") and api["count"] >= COLLAPSE_MIN_SAMPLES and over(api["p95"], COLLAPSE_P95_MS)
        for api in apis.values())


def judge(window):
    """판정 구간의 verdict, reasons, collapsed를 채운다."""
    rule = window["rule"]
    if rule == "record":
        return
    problems = []
    for label, api in window["apis"].items():
        found = api_problems(rule, label, api)
        api["passed"] = not found
        problems += found
    if not window["apis"]:
        problems.append("판정할 요청이 없다")
    delivery = window["delivery"]
    if delivery["count"] == 0:
        problems.append("알림 전달 지연 표본이 없다(판정 불가)")
    elif delivery["p95"] > DELIVERY_P95_MS:
        problems.append(f"알림 전달 p95 {delivery['p95']:.3f}ms > {DELIVERY_P95_MS}ms")
    if window["stream_gaps"]:
        problems.append(f"알림 순번 어긋남 {window['stream_gaps']}건")

    invalid = []
    if window["dropped"]:
        invalid.append(f"무효: 시작하지 못한 흐름 {window['dropped']}건")
    # 한계 구간의 로그인 실패는 서버가 무너지고 있다는 신호라 무효로 만들지 않는다
    if window["login_failures"] and rule != "limit":
        invalid.append(f"무효: 로그인 실패 {window['login_failures']}건")

    window["verdict"] = "invalid" if invalid else "fail" if problems else "pass"
    window["reasons"] = invalid + problems
    if rule == "limit":
        window["collapsed"] = collapsed(window["apis"])


def summarize(samples, start, name, rule, offset_from, offset_to):
    low, high = start + offset_from, start + offset_to  # from은 포함, to는 뺀다
    apis, excluded = {}, {}
    for api in sorted(samples.requests, key=lambda a: (GROUPS.get(a, ""), a[1], a[0])):
        times, millis, failed = samples.requests[api]
        count = failures = 0
        successes = array("d")
        for timestamp, value, failure in zip(times, millis, failed):
            if low <= timestamp < high:
                count += 1
                if failure:
                    failures += 1
                else:
                    successes.append(value)
        if not count:
            continue
        if api[1] in samples.excluded:
            entry = excluded.setdefault(api[1], {"count": 0, "failures": 0})
            entry["count"] += count
            entry["failures"] += failures
        else:
            apis[f"{api[0]} {api[1]}"] = api_result(GROUPS[api], successes, failures, count)

    delivered = [value for timestamp, value in zip(*samples.delivery) if low <= timestamp < high]
    requests = sum(api["count"] for api in apis.values())
    window = {
        "name": name,
        "rule": rule,
        "from": offset_from,
        "to": offset_to,
        "requests": requests,
        "rps": requests / (offset_to - offset_from),
        "apis": apis,
        "delivery": {"count": len(delivered), **distribution(delivered)},
        "excluded": excluded,
        **{field: int(sum(value for timestamp, value in rows if low <= timestamp < high))
           for field, rows in samples.counters.items()},
        "verdict": "record",
        "reasons": [],
        "collapsed": None,
    }
    judge(window)
    return window


def passed_throughput(windows):
    """한계 구간을 설정 순서대로 볼 때 처음부터 이어서 통과한 마지막 구간."""
    last = None
    for window in windows:
        if window["rule"] != "limit":
            continue
        if window["verdict"] != "pass":
            break
        last = {"name": window["name"], "rps": window["rps"]}
    return last


def analyze(out_dir, windows=None, start=None, baseline=False, point=None):
    parsed = parse_windows(windows) if windows else None
    samples = read(Path(out_dir), baseline, point is not None)
    if start is None:
        start = samples.load_start
    if start is None:
        raise InputError("부하 구간의 요청이 없어 시작 시각을 알 수 없다")
    results = [summarize(samples, start, *window) for window in parsed or whole_load(samples, start)]
    return {"start": start, "windows": results, "passed_throughput": passed_throughput(results)}


def load_windows(config_path, point=None):
    try:
        config = json.loads(Path(config_path).read_text(encoding="utf-8"))
    except (OSError, ValueError) as error:
        raise InputError(f"설정 파일을 읽을 수 없다: {error}")
    if point is None:
        return config.get("analysis", {}).get("windows")
    windows = config.get("points", {}).get(point, {}).get("windows")
    if not windows:
        raise InputError(f"{config_path}에 points.{point}.windows가 없다")
    return windows


VERDICTS = {"pass": "통과", "fail": "실패", "invalid": "무효", "record": "판정 없음"}


def number(value):
    return "-" if value is None else f"{value:.3f}"


def report(result):
    print(f"부하 시작 시각: {result['start']}")
    for window in result["windows"]:
        print(f"\n## {window['name']} ({window['rule']}, {window['from']:g}초 이상 {window['to']:g}초 미만): {VERDICTS[window['verdict']]}")
        print(f"판정 대상 요청 {window['requests']}건, 초당 {window['rps']:.3f}건\n")
        print("| 묶음 | API | 요청 | 실패 | 실패율 | p50(ms) | p95(ms) | p99(ms) | 판정 |")
        print("|---|---|---|---|---|---|---|---|---|")
        for label, api in window["apis"].items():
            passed = "-" if api["passed"] is None else "통과" if api["passed"] else "실패"
            print(f"| {api['group']} | {label} | {api['count']} | {api['failures']} | {api['failure_rate']:.4%} | "
                  f"{number(api['p50'])} | {number(api['p95'])} | {number(api['p99'])} | {passed} |")
        delivery = window["delivery"]
        print(f"\n알림 전달: 표본 {delivery['count']}, p50 {number(delivery['p50'])}, p95 {number(delivery['p95'])}, "
              f"p99 {number(delivery['p99'])} (ms)")
        print(f"시작하지 못한 흐름 {window['dropped']}, 로그인 실패 {window['login_failures']}, "
              f"알림 순번 어긋남 {window['stream_gaps']}")
        for name, entry in window["excluded"].items():
            print(f"판정에서 뺀 요청 {name}: {entry['count']}건, 실패 {entry['failures']}건")
        if window["collapsed"] is not None:
            print(f"무너짐: {'예' if window['collapsed'] else '아니오'}")
        for reason in window["reasons"]:
            print(f"- {reason}")
    if any(window["rule"] == "limit" for window in result["windows"]):
        passed = result["passed_throughput"]
        print(f"\n합격 처리량: {passed['name']} (초당 {passed['rps']:.3f}건)" if passed else "\n합격 처리량: 통과한 구간 없음")


def main(argv=None):
    parser = argparse.ArgumentParser(description="k6 CSV로 판정 기준을 계산한다")
    parser.add_argument("out_dir")
    parser.add_argument("--config", help="analysis.windows가 있는 설정 파일")
    parser.add_argument("--start", type=float, help="부하 시작 시각(초, 유닉스 시각)")
    parser.add_argument("--baseline", action="store_true", help="baseline.csv만 읽는다")
    parser.add_argument("--point", help="points.csv만 읽고 설정의 points.<지점>.windows를 쓴다")
    args = parser.parse_args(argv)
    try:
        if args.point and (args.baseline or not args.config):
            raise InputError("--point는 --config와 함께 쓰고 --baseline과 함께 쓰지 않는다")
        windows = load_windows(args.config, args.point) if args.config else None
        result = analyze(args.out_dir, windows=windows, start=args.start, baseline=args.baseline, point=args.point)
    except InputError as error:
        print(f"입력 오류: {error}", file=sys.stderr)
        return 2
    report(result)
    failed = any(w["rule"] in ("steady", "peak") and w["verdict"] != "pass" for w in result["windows"])
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
