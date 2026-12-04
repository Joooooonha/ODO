#!/usr/bin/env python3
"""측정 중에 k6의 요청별 기록(CSV)에 새로 쓰인 줄만 읽어 간격마다 한 줄을 출력한다.
InternalDocs/Spec/13_LoadTest_spec.md의 "밤 측정"의 "감시 스크립트"와 "재측정 준비"의 "자동 중단".

실행: python3 watch.py <OUT_DIR> [--interval 30] [--auto-stop]
- OUT_DIR의 individual, group, manager, points의 .csv 중 있는 것을 읽는다. k6를 띄운 뒤에 켠다.
- 준비(prep) 시나리오와 판정에서 빼는 요청은 세지 않는다. 시간 초과 비율은 성공한 요청으로 계산한다.
- p95가 1초(5초)를 넘는 것은 초과 비율이 5%를 넘는 것과 같다.
- --auto-stop이 없으면 판단하지 않는다. 있으면 서버를 지키려고, 나쁜 간격이 이어져 60초가 되면 k6를 끄고 코드 3으로 끝난다.
  나쁜 간격은 끝난 모든 요청(준비 포함)의 실패가 10% 이상이거나, 부하가 시작된 뒤 끝난 요청이 하나도 없는 간격이다.
"""

import argparse
import csv
import subprocess
import sys
import time
from pathlib import Path

import analyze

FILES = ("individual", "group", "manager", "points")
SLOW_MS = 1000  # 화면 열기와 누르고 기다리기(A, B)
VERY_SLOW_MS = 5000  # 전체 요청

# 자동 중단(13 spec "재측정 준비")
STOP_FAILURE_RATE = 0.10
STOP_SECONDS = 60
KILL_AFTER_SECONDS = 30
STOPPED = 3  # 자동으로 중단했을 때의 끝나는 코드


class Tail:
    """파일에 새로 쓰인 완전한 줄을 읽는다. 덜 쓰인 마지막 줄은 다음에 읽는다."""

    def __init__(self, path, skip_existing):
        self.path = path
        self.header = None
        self.offset = 0
        header = self._lines(limit=1)
        if header:
            self.header = next(csv.reader(header))
        if skip_existing:
            self._lines()

    def _lines(self, limit=None):
        lines = []
        with open(self.path, "rb") as f:
            f.seek(self.offset)
            for raw in f:
                if not raw.endswith(b"\n"):
                    break
                self.offset += len(raw)
                lines.append(raw.decode("utf-8"))
                if limit and len(lines) >= limit:
                    break
        return lines

    def rows(self):
        """새 줄을 (머리줄, 줄들)로 돌려준다."""
        if self.header is None:
            header = self._lines(limit=1)
            if not header:
                return None, []
            self.header = next(csv.reader(header))
        return self.header, csv.reader(self._lines())


class Watcher:
    def __init__(self, out_dir):
        self.out_dir = Path(out_dir)
        self.tails = {}
        self.load_started = False  # 준비가 아닌 요청을 본 적이 있는가
        self._find(skip_existing=True)
        if not self.tails:
            raise analyze.InputError(f"{self.out_dir}에 {', '.join(FILES)}의 .csv가 없다")

    def _find(self, skip_existing):
        for name in FILES:
            path = self.out_dir / f"{name}.csv"
            if name not in self.tails and path.exists():
                self.tails[name] = Tail(path, skip_existing)

    def poll(self, seconds):
        """지난번 뒤에 쓰인 줄의 값. seconds는 초당 요청을 나눌 간격이다."""
        self._find(skip_existing=False)  # 감시를 켠 뒤에 생긴 파일은 처음부터 읽는다
        requests = failures = waited = slow = succeeded = very_slow = dropped = 0
        completed = completed_failures = 0  # 준비와 판정에서 빼는 요청까지 센다(자동 중단)
        for tail in self.tails.values():
            header, rows = tail.rows()
            if header is None:
                continue
            metric_at, value_at, method_at, name_at, scenario_at, status_at = (
                header.index(c) for c in ("metric_name", "metric_value", "method", "name", "scenario", "status"))
            for row in rows:
                metric = row[metric_at]
                prep = row[scenario_at] == "prep"
                if metric == "dropped_iterations":
                    dropped += 0 if prep else int(float(row[value_at]))
                    continue
                if metric != analyze.REQUEST:
                    continue
                status = int(row[status_at] or 0)
                failed = status == 0 or status >= 400
                completed += 1
                completed_failures += failed
                if prep:
                    continue
                self.load_started = True
                if row[name_at] in analyze.POINT_EXCLUDED:
                    continue
                requests += 1
                if failed:
                    failures += 1
                    continue
                millis = float(row[value_at])
                succeeded += 1
                very_slow += millis > VERY_SLOW_MS
                if analyze.GROUPS.get((row[method_at], row[name_at])) in ("A", "B"):
                    waited += 1
                    slow += millis > SLOW_MS
        return {
            "requests": requests,
            "rps": requests / seconds,
            "failure_rate": failures / requests if requests else None,
            "slow_waited": slow / waited if waited else None,
            "very_slow": very_slow / succeeded if succeeded else None,
            "dropped": dropped,
            "completed": completed,
            "completed_failure_rate": completed_failures / completed if completed else None,
            "load_started": self.load_started,
        }


class StopRule:
    """나쁜 간격이 이어진 시간을 센다. 정상 간격이 끼면 처음부터 센다."""

    def __init__(self):
        self.bad_seconds = 0

    def check(self, values, seconds):
        """중단해야 하면 이유, 아니면 None."""
        rate = values["completed_failure_rate"]
        if rate is not None and rate >= STOP_FAILURE_RATE:
            reason = f"모든 요청의 실패 {percent(rate)}"
        elif rate is None and values["load_started"]:
            reason = "부하 중에 끝난 요청이 없음"
        else:
            self.bad_seconds = 0
            return None
        self.bad_seconds += seconds
        if self.bad_seconds < STOP_SECONDS:
            return None
        return f"{reason} ({self.bad_seconds:.0f}초 이어짐)"


def k6_running():
    return subprocess.run(["pgrep", "-x", "k6"], stdout=subprocess.DEVNULL).returncode == 0


def stop_k6():
    """k6에 Ctrl+C와 같은 신호를 보내 CSV를 마저 쓰고 끝나게 한다. 남아 있으면 강제로 끝낸다."""
    subprocess.run(["pkill", "-INT", "-x", "k6"])
    deadline = time.monotonic() + KILL_AFTER_SECONDS
    while k6_running():
        if time.monotonic() >= deadline:
            print(f"{KILL_AFTER_SECONDS}초 뒤에도 k6가 남아 강제로 끝낸다", flush=True)
            subprocess.run(["pkill", "-KILL", "-x", "k6"])
            return
        time.sleep(1)


def percent(value):
    return "-" if value is None else f"{value:.2%}"


def line(values):
    return (f"{time.strftime('%H:%M:%S')} 요청 {values['requests']} (초당 {values['rps']:.1f}) | "
            f"실패 {percent(values['failure_rate'])} | 화면·누르기 1초 초과 {percent(values['slow_waited'])} | "
            f"전체 5초 초과 {percent(values['very_slow'])} | 시작 못 한 흐름 {values['dropped']}")


def main(argv=None, sleep=time.sleep, clock=time.monotonic, running=k6_running, stop=stop_k6):
    parser = argparse.ArgumentParser(description="측정 중의 k6 CSV를 감시한다")
    parser.add_argument("out_dir")
    parser.add_argument("--interval", type=float, default=30)
    parser.add_argument("--auto-stop", action="store_true", help="실패 10% 이상이나 응답 없음이 60초 이어지면 k6를 끈다")
    args = parser.parse_args(argv)
    try:
        watcher = Watcher(args.out_dir)
    except analyze.InputError as error:
        print(f"입력 오류: {error}", file=sys.stderr)
        return 2
    rule = StopRule() if args.auto_stop else None
    last = clock()
    try:
        while True:
            sleep(args.interval)
            now = clock()
            elapsed, last = now - last, now
            values = watcher.poll(elapsed)
            print(line(values), flush=True)
            if rule is None:
                continue
            if not running():
                print("k6 프로세스가 없다. 감시를 끝낸다", flush=True)
                return 0
            reason = rule.check(values, elapsed)
            if reason:
                print(f"자동 중단: {reason}. k6를 끈다", flush=True)
                stop()
                return STOPPED
    except KeyboardInterrupt:
        return 0


if __name__ == "__main__":
    sys.exit(main())
