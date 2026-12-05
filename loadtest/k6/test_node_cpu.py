#!/usr/bin/env python3
"""node_cpu.py의 테스트. InternalDocs/Spec/13_LoadTest_spec.md의 "P1 한계 TPS 측정"의 검증 PT1.

실행: loadtest/k6에서 python3 -m unittest
"""

import contextlib
import io
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import node_cpu  # noqa: E402

TICK = 100  # 초당 틱. 노드(리눅스)의 값이다


def write_stat(proc, user=0, nice=0, system=0, idle=0, iowait=0, irq=0, softirq=0, steal=0, guest=0):
    """노드 전체의 CPU 시간(틱, 두 코어의 합). guest는 user에 이미 들어 있는 값이다."""
    (proc / "stat").write_text(
        f"cpu  {user} {nice} {system} {idle} {iowait} {irq} {softirq} {steal} {guest} 0\n"
        "cpu0 1 0 1 1 0 0 0 0 0 0\n"
        "intr 12345\n", encoding="ascii")


def write_process(proc, pid, name, utime, stime):
    directory = proc / str(pid)
    directory.mkdir(exist_ok=True)
    (directory / "comm").write_text(f"{name}\n", encoding="ascii")
    # utime과 stime은 14, 15번째 칸이다. 뒤의 900, 900(끝난 자식의 시간)은 세지 않는다
    (directory / "stat").write_text(
        f"{pid} ({name}) S 1 1 1 0 -1 4194560 100 0 0 0 {utime} {stime} 900 900 20 0 40 0 500 0 0\n",
        encoding="ascii")


class NodeCpuTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.proc = Path(temp.name)

    def write_first(self):
        write_stat(self.proc, user=5000, system=2000, idle=90000, iowait=100, softirq=300, steal=10, guest=0)
        write_process(self.proc, 101, "java", utime=3000, stime=1000)
        write_process(self.proc, 202, "traefik", utime=400, stime=100)
        write_process(self.proc, 303, "python3", utime=10, stime=10)

    def write_second(self):
        """첫 값에서 2,000틱(두 코어 10초)이 지났다. 그중 쉼 450, 입출력 대기 50."""
        write_stat(self.proc, user=6000, system=2400, idle=90450, iowait=150, softirq=380, steal=30, guest=500)
        write_process(self.proc, 101, "java", utime=3900, stime=1200)
        write_process(self.proc, 202, "traefik", utime=550, stime=150)
        write_process(self.proc, 303, "python3", utime=5000, stime=5000)

    def test_pt1_computes_cpu_seconds_and_busy_ratio_between_two_reads(self):
        self.write_first()
        before = node_cpu.read(self.proc)
        self.write_second()

        got = node_cpu.values(before, node_cpu.read(self.proc), TICK)

        self.assertAlmostEqual(got["node_s"], 15.0)  # 2,000틱 중 쉼과 입출력 대기를 뺀 1,500틱. guest는 다시 더하지 않는다
        self.assertAlmostEqual(got["java_s"], 11.0)
        self.assertAlmostEqual(got["traefik_s"], 2.0)
        self.assertAlmostEqual(got["busy"], 0.75)

    def test_pt1_missing_process_is_zero(self):
        write_stat(self.proc, user=100, idle=100)
        before = node_cpu.read(self.proc)
        write_stat(self.proc, user=200, idle=200)

        got = node_cpu.values(before, node_cpu.read(self.proc), TICK)

        self.assertEqual(got["java_s"], 0)
        self.assertEqual(got["traefik_s"], 0)
        self.assertAlmostEqual(got["node_s"], 1.0)

    def test_pt1_replaced_process_is_not_counted_in_that_interval(self):
        """구간 안에서 프로세스가 바뀌면 두 값에 모두 있는 것만 센다. 음수나 시작부터의 누적이 섞이지 않는다."""
        self.write_first()
        before = node_cpu.read(self.proc)
        self.write_second()
        shutil.rmtree(self.proc / "101")
        write_process(self.proc, 404, "java", utime=2500, stime=500)

        got = node_cpu.values(before, node_cpu.read(self.proc), TICK)

        self.assertEqual(got["java_s"], 0)
        self.assertAlmostEqual(got["traefik_s"], 2.0)

    def test_pt1_prints_one_line_per_interval(self):
        self.write_first()
        now, sleeps = [1796470000.0], []

        def sleep(seconds):
            if sleeps:
                raise KeyboardInterrupt
            sleeps.append(seconds)
            now[0] += seconds
            self.write_second()

        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            code = node_cpu.main(["--proc", str(self.proc), "--interval", "10"], sleep=sleep, clock=lambda: now[0],
                                 tick=TICK)

        self.assertEqual(code, 0)
        self.assertEqual(sleeps, [10.0])
        self.assertEqual(out.getvalue().splitlines(),
                         ["1796470010 | 10.0초 | 노드 15.00 | java 11.00 | traefik 2.00 | 사용률 0.75"])


if __name__ == "__main__":
    unittest.main()
