#!/usr/bin/env python3
"""측정 중에 k6의 요청별 기록(CSV)에 새로 쓰인 줄만 읽어 간격마다 한 줄을 출력한다.
InternalDocs/Spec/13_LoadTest_spec.md의 "밤 측정"의 "감시 스크립트". 판단은 하지 않는다.

실행: python3 watch.py <OUT_DIR> [--interval 30]
- OUT_DIR의 individual, group, manager, points의 .csv 중 있는 것을 읽는다. k6를 띄운 뒤에 켠다.
- 준비(prep) 시나리오와 판정에서 빼는 요청은 세지 않는다. 시간 초과 비율은 성공한 요청으로 계산한다.
- p95가 1초(5초)를 넘는 것은 초과 비율이 5%를 넘는 것과 같다.
"""

import argparse
import csv
import sys
import time
from pathlib import Path

import analyze

FILES = ("individual", "group", "manager", "points")
SLOW_MS = 1000  # 화면 열기와 누르고 기다리기(A, B)
VERY_SLOW_MS = 5000  # 전체 요청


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
        for tail in self.tails.values():
            header, rows = tail.rows()
            if header is None:
                continue
            metric_at, value_at, method_at, name_at, scenario_at, status_at = (
                header.index(c) for c in ("metric_name", "metric_value", "method", "name", "scenario", "status"))
            for row in rows:
                metric = row[metric_at]
                if row[scenario_at] == "prep":
                    continue
                if metric == "dropped_iterations":
                    dropped += int(float(row[value_at]))
                    continue
                if metric != analyze.REQUEST or row[name_at] in analyze.POINT_EXCLUDED:
                    continue
                requests += 1
                status = int(row[status_at] or 0)
                if status == 0 or status >= 400:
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
        }


def percent(value):
    return "-" if value is None else f"{value:.2%}"


def line(values):
    return (f"{time.strftime('%H:%M:%S')} 요청 {values['requests']} (초당 {values['rps']:.1f}) | "
            f"실패 {percent(values['failure_rate'])} | 화면·누르기 1초 초과 {percent(values['slow_waited'])} | "
            f"전체 5초 초과 {percent(values['very_slow'])} | 시작 못 한 흐름 {values['dropped']}")


def main(argv=None):
    parser = argparse.ArgumentParser(description="측정 중의 k6 CSV를 감시한다")
    parser.add_argument("out_dir")
    parser.add_argument("--interval", type=float, default=30)
    args = parser.parse_args(argv)
    try:
        watcher = Watcher(args.out_dir)
    except analyze.InputError as error:
        print(f"입력 오류: {error}", file=sys.stderr)
        return 2
    last = time.monotonic()
    try:
        while True:
            time.sleep(args.interval)
            now = time.monotonic()
            print(line(watcher.poll(now - last)), flush=True)
            last = now
    except KeyboardInterrupt:
        return 0


if __name__ == "__main__":
    sys.exit(main())
