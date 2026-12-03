#!/usr/bin/env python3
"""k6 요청별 기록(CSV)으로 검증 K5~K7을 확인한다. InternalDocs/Spec/13_LoadTest_spec.md의 "부하 스크립트 (k6)"의 "검증".

실행: python3 verify.py <OUT_DIR>
- OUT_DIR에는 run.sh가 남긴 individual.csv, group.csv, manager.csv와, baseline.js를 --out csv=<OUT_DIR>/baseline.csv로 돌린 결과가 있다.
- K1~K4는 k6의 합격 조건(thresholds)이 확인한다. 이 스크립트는 여러 실행을 합쳐야 하거나 끝난 뒤에 보는 것만 확인한다.
  - K5: 네 실행을 합친 API별 요청 비율이 spec의 비율 표와 ±2%p 안이다(준비 구간, 로그인, 관리 API, 저장소 업로드는 뺀다).
  - K6: name 태그에 숫자 ID가 없다.
  - K7: 기준선이 가상 사용자 1명으로 돌고(겹치는 요청 없음), 비율 표의 API를 모두 한 번 이상 부른다.
"""

import csv
import re
import sys
from collections import Counter
from pathlib import Path

TOLERANCE = 2.0

# spec "사용자 흐름"의 API별 비율(%, 주간 202.5회 기준). 코멘트 작성은 스레드 열기와 답글을 합친다.
RATIO = {
    ("POST", "/api/practice-videos/{id}/plays"): 20.7,
    ("GET", "/api/notifications/unseen"): 8.6,
    ("GET", "/api/home"): 8.6,
    ("GET", "/api/schedules/{scheduleId}"): 7.9,
    ("GET", "/api/notifications"): 6.9,
    ("PUT", "/api/notifications/opened"): 6.9,
    ("GET", "/api/teams/{teamId}/schedules"): 6.9,
    ("GET", "/api/practice-videos/{id}"): 6.9,
    ("PUT", "/api/practice-videos/{id}/views/me"): 6.9,
    ("GET", "/api/performances/{performanceId}/practice-videos"): 5.2,
    ("GET", "/api/practice-videos/{id}/threads"): 5.2,
    ("GET", "/api/vote-requests/{requestId}"): 3.0,
    ("GET", "/api/me"): 1.7,
    ("GET", "/api/teams/{teamId}"): 1.7,
    ("COMMENT", "코멘트 작성"): 1.7,
    ("POST", "/api/schedules/{scheduleId}/votes"): 1.0,
}
COMMENT = {("POST", "/api/practice-videos/{id}/threads"), ("POST", "/api/practice-video-threads/{threadId}/comments")}

# 비율 표의 "일정 만들기와 수정, 영상 올리기(0.1% 미만)". 기준선(K7)에서만 본다.
MANAGEMENT = {
    ("POST", "/api/teams/{teamId}/schedules"),
    ("PUT", "/api/schedules/{scheduleId}"),
    ("POST", "/api/performances/{performanceId}/practice-videos"),
    ("POST", "/api/practice-videos/{id}/upload-completion"),
}
EXCLUDED_FROM_MIX = {"/api/auth/refresh", "storage-upload"}


def requests(path):
    """http_reqs 행만 (scenario, method, name)으로 읽는다."""
    with open(path, newline="", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            if row["metric_name"] == "http_reqs":
                yield row["scenario"], row["method"], row["name"]


def metric_values(path, metric):
    with open(path, newline="", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            if row["metric_name"] == metric:
                yield row["scenario"], float(row["metric_value"])


def check_mix(out_dir):
    counts = Counter()
    for role in ("individual", "group", "manager"):
        for scenario, method, name in requests(out_dir / f"{role}.csv"):
            if scenario == "prep" or name in EXCLUDED_FROM_MIX or (method, name) in MANAGEMENT:
                continue
            key = ("COMMENT", "코멘트 작성") if (method, name) in COMMENT else (method, name)
            counts[key] += 1
    total = sum(counts.values())
    failures = []
    print(f"K5 API 비율 (요청 {total}건)")
    for key, expected in RATIO.items():
        actual = 100.0 * counts[key] / total if total else 0.0
        ok = abs(actual - expected) <= TOLERANCE
        print(f"  {'통과' if ok else '실패'} {key[0]:7} {key[1]:52} 기대 {expected:5.1f}% 실제 {actual:5.1f}%")
        if not ok:
            failures.append(f"K5 {key}")
    unknown = set(counts) - set(RATIO)
    if unknown:
        failures.append(f"K5 비율 표에 없는 API: {sorted(unknown)}")
    return failures


def check_names(out_dir):
    names = set()
    for role in ("individual", "group", "manager", "stream", "baseline"):
        path = out_dir / f"{role}.csv"
        if path.exists():
            names.update(name for _, _, name in requests(path))
    with_ids = sorted(name for name in names if re.search(r"\d", name))
    print(f"K6 name 태그 {len(names)}개, 숫자가 든 것 {len(with_ids)}개")
    return [f"K6 숫자가 든 name 태그: {with_ids}"] if with_ids else []


def check_baseline(out_dir):
    path = out_dir / "baseline.csv"
    if not path.exists():
        return ["K7 baseline.csv가 없다"]
    called = {(method, name) for scenario, method, name in requests(path) if scenario == "baseline"}
    expected = {key for key in RATIO if key[0] != "COMMENT"} | COMMENT | MANAGEMENT
    missing = sorted(expected - called)
    max_vus = max((value for scenario, value in metric_values(path, "vus")), default=0)
    print(f"K7 기준선 API {len(called)}개, 빠진 것 {len(missing)}개, 가상 사용자 최대 {max_vus:.0f}명")
    failures = []
    if missing:
        failures.append(f"K7 기준선에서 부르지 않은 API: {missing}")
    if max_vus > 1:
        failures.append(f"K7 기준선의 가상 사용자가 {max_vus:.0f}명이다")
    return failures


def main():
    out_dir = Path(sys.argv[1] if len(sys.argv) > 1 else "out")
    failures = check_mix(out_dir) + check_names(out_dir) + check_baseline(out_dir)
    if failures:
        print("\n실패")
        for failure in failures:
            print(f"  - {failure}")
        sys.exit(1)
    print("\nK5~K7 통과")


if __name__ == "__main__":
    main()
