#!/usr/bin/env python3
"""앱 노드의 메모리와 다시 읽기를 간격마다 한 줄로 출력한다.
InternalDocs/Spec/13_LoadTest_spec.md의 "재측정 준비"의 "노드 감시".

실행(노드에서): python3 node_watch.py [--interval 10] [--proc /proc]
- 메모리가 모자란 노드에서 감시가 부담이 되지 않게 kubectl을 부르지 않고 /proc/meminfo와 /proc/vmstat만 읽는다.
  외부 프로세스를 띄우지 않고, 이 파일 하나로 돈다(노드에는 레포가 없어 파일 하나만 받는다).
- 중단 기준에 닿으면 줄 끝에 표시만 한다. 부하는 사람이 부하 머신에서 끈다(pkill -INT -x k6).
"""

import argparse
import sys
import time
from pathlib import Path

MAJFAULT_LIMIT = 500  # 초당. 스왑 없는 장애 한 번에서 나온 값(평소 1~6, 멈출 때 645 이상)
MAJFAULT_SECONDS = 60
AVAILABLE_LIMIT_MB = 100


def read(proc):
    """meminfo(kB)와 vmstat(누적 횟수)의 값."""
    result = {}
    for name in ("meminfo", "vmstat"):
        with open(Path(proc) / name, encoding="ascii") as f:
            for row in f:
                parts = row.split()
                result[parts[0].rstrip(":")] = int(parts[1])
    return result


def values(before, after, seconds):
    def per_second(key):
        return (after[key] - before[key]) / seconds

    return {
        "available_mb": after["MemAvailable"] / 1024,
        "cache_mb": after["Cached"] / 1024,
        "swap_used_mb": (after["SwapTotal"] - after["SwapFree"]) / 1024,
        "majfault_per_s": per_second("pgmajfault"),
        "swap_in_per_s": per_second("pswpin"),
        "swap_out_per_s": per_second("pswpout"),
        "read_mb_per_s": per_second("pgpgin") / 1024,  # pgpgin은 KB
        "oom_kills": after.get("oom_kill", 0),
    }


class Alarm:
    def __init__(self):
        self.faulting_seconds = 0

    def check(self, current, seconds):
        """중단 기준에 닿은 이유들."""
        reasons = []
        if current["majfault_per_s"] >= MAJFAULT_LIMIT:
            self.faulting_seconds += seconds
        else:
            self.faulting_seconds = 0
        if self.faulting_seconds >= MAJFAULT_SECONDS:
            reasons.append(f"major fault 초당 {MAJFAULT_LIMIT} 이상이 {self.faulting_seconds:.0f}초")
        if current["available_mb"] < AVAILABLE_LIMIT_MB:
            reasons.append(f"남은 메모리 {AVAILABLE_LIMIT_MB}MB 미만")
        return reasons


def line(current, reasons):
    text = (f"{time.strftime('%H:%M:%S')} 남은 {current['available_mb']:.0f}MB | 캐시 {current['cache_mb']:.0f}MB | "
            f"스왑 {current['swap_used_mb']:.0f}MB | major fault {current['majfault_per_s']:.0f}/s | "
            f"스왑 읽기 {current['swap_in_per_s']:.0f} 쓰기 {current['swap_out_per_s']:.0f} 페이지/s | "
            f"디스크 읽기 {current['read_mb_per_s']:.1f}MB/s | OOM {current['oom_kills']}")
    if reasons:
        text += f" | !! 중단: {', '.join(reasons)}"
    return text


def main(argv=None, sleep=time.sleep, clock=time.monotonic):
    parser = argparse.ArgumentParser(description="노드의 메모리와 다시 읽기를 감시한다")
    parser.add_argument("--interval", type=float, default=10)
    parser.add_argument("--proc", default="/proc")
    args = parser.parse_args(argv)
    try:
        before, last = read(args.proc), clock()
        alarm = Alarm()
        while True:
            sleep(args.interval)
            after, now = read(args.proc), clock()
            current = values(before, after, now - last)
            print(line(current, alarm.check(current, now - last)), flush=True)
            before, last = after, now
    except OSError as error:
        print(f"입력 오류: {error}", file=sys.stderr)
        return 2
    except KeyboardInterrupt:
        return 0


if __name__ == "__main__":
    sys.exit(main())
