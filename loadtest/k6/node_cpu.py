#!/usr/bin/env python3
"""앱 노드의 CPU 사용을 간격마다 한 줄로 출력한다. InternalDocs/Spec/13_LoadTest_spec.md의 "P1 한계 TPS 측정".

실행(노드에서): python3 node_cpu.py [--interval 10] [--proc /proc]
- /proc의 stat, comm만 읽는다. 외부 프로세스를 띄우지 않고, 이 파일 하나로 돈다(노드에는 레포가 없어 파일 하나만 받는다).
- 줄의 앞은 구간이 끝난 유닉스 시각이다. 부하의 판정 구간 안에 든 줄만 모아 CPU초를 구간 길이로 나눈다.
- java와 traefik은 그 이름의 프로세스를 모두 더한다. 구간 안에서 새로 뜨거나 끝난 프로세스는 그 구간에서 세지 않는다.
"""

import argparse
import os
import sys
import time
from pathlib import Path

NAMES = ("java", "traefik")


def read(proc):
    """노드 전체의 CPU 시간(틱)과 NAMES 프로세스마다의 CPU 시간(틱)."""
    proc = Path(proc)
    with open(proc / "stat", encoding="ascii") as f:
        # user nice system idle iowait irq softirq steal. 뒤의 guest는 user에 이미 들어 있다
        cpu = [int(value) for value in f.readline().split()[1:9]]
    processes = {name: {} for name in NAMES}
    for entry in proc.iterdir():
        if not entry.name.isdigit():
            continue
        try:
            name = (entry / "comm").read_text(errors="replace").strip()
            if name not in processes:
                continue
            fields = (entry / "stat").read_text(errors="replace").rsplit(")", 1)[1].split()
        except OSError:
            continue  # 읽는 사이에 끝난 프로세스
        processes[name][entry.name] = int(fields[11]) + int(fields[12])  # utime + stime
    total = sum(cpu)
    return {"total": total, "busy": total - cpu[3] - cpu[4], "processes": processes}


def values(before, after, tick):
    """두 값 사이의 CPU초와 노드의 CPU 사용률(0~1)."""

    def used(name):
        old, new = before["processes"][name], after["processes"][name]
        return sum(new[pid] - old[pid] for pid in new if pid in old) / tick

    span = after["total"] - before["total"]
    busy = after["busy"] - before["busy"]
    return {
        "node_s": busy / tick,
        "java_s": used("java"),
        "traefik_s": used("traefik"),
        "busy": busy / span if span > 0 else 0.0,
    }


def line(at, seconds, current):
    return (f"{at:.0f} | {seconds:.1f}초 | 노드 {current['node_s']:.2f} | java {current['java_s']:.2f} | "
            f"traefik {current['traefik_s']:.2f} | 사용률 {current['busy']:.2f}")


def main(argv=None, sleep=time.sleep, clock=time.time, tick=None):
    parser = argparse.ArgumentParser(description="노드의 CPU 사용을 간격마다 출력한다")
    parser.add_argument("--interval", type=float, default=10)
    parser.add_argument("--proc", default="/proc")
    args = parser.parse_args(argv)
    tick = tick or os.sysconf("SC_CLK_TCK")
    try:
        before, last = read(args.proc), clock()
        while True:
            sleep(args.interval)
            after, now = read(args.proc), clock()
            print(line(now, now - last, values(before, after, tick)), flush=True)
            before, last = after, now
    except OSError as error:
        print(f"입력 오류: {error}", file=sys.stderr)
        return 2
    except KeyboardInterrupt:
        return 0


if __name__ == "__main__":
    sys.exit(main())
