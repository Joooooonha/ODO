#!/usr/bin/env python3
"""node_watch.py의 테스트. InternalDocs/Spec/13_LoadTest_spec.md의 "재측정 준비"의 검증 NW1~NW2.

실행: loadtest/k6에서 python3 -m unittest
"""

import contextlib
import io
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import node_watch  # noqa: E402


def write_proc(directory, available_kb=184320, cached_kb=225280, swap_free_kb=1994752,
               pgpgin=1000, majfault=500, swpin=10, swpout=20, oom=0):
    (directory / "meminfo").write_text(
        "MemTotal:        1878016 kB\n"
        "MemFree:           50000 kB\n"
        f"MemAvailable:    {available_kb} kB\n"
        "Buffers:            9000 kB\n"
        f"Cached:          {cached_kb} kB\n"
        "SwapCached:          100 kB\n"
        "SwapTotal:       2097152 kB\n"
        f"SwapFree:        {swap_free_kb} kB\n", encoding="utf-8")
    (directory / "vmstat").write_text(
        "nr_free_pages 12500\n"
        f"pgpgin {pgpgin}\n"
        "pgpgout 2000\n"
        f"pswpin {swpin}\n"
        f"pswpout {swpout}\n"
        "pgfault 900000\n"
        f"pgmajfault {majfault}\n"
        f"oom_kill {oom}\n", encoding="utf-8")


def values(available_mb=300, majfault_per_s=5.0):
    return {"available_mb": available_mb, "cache_mb": 200, "swap_used_mb": 0, "majfault_per_s": majfault_per_s,
            "swap_in_per_s": 0.0, "swap_out_per_s": 0.0, "read_mb_per_s": 0.1, "oom_kills": 0}


class NodeWatchTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.proc = Path(temp.name)

    def test_nw1_computes_values_between_two_reads(self):
        write_proc(self.proc)
        before = node_watch.read(self.proc)
        write_proc(self.proc, pgpgin=1000 + 102400, majfault=500 + 6450, swpin=10 + 1000, swpout=20 + 50, oom=1)

        got = node_watch.values(before, node_watch.read(self.proc), 10)

        self.assertAlmostEqual(got["available_mb"], 180)
        self.assertAlmostEqual(got["cache_mb"], 220)
        self.assertAlmostEqual(got["swap_used_mb"], 100)
        self.assertAlmostEqual(got["majfault_per_s"], 645)
        self.assertAlmostEqual(got["swap_in_per_s"], 100)
        self.assertAlmostEqual(got["swap_out_per_s"], 5)
        self.assertAlmostEqual(got["read_mb_per_s"], 10)  # pgpgin은 KB
        self.assertEqual(got["oom_kills"], 1)

    def test_nw2_major_faults_must_last_a_minute(self):
        alarm = node_watch.Alarm()
        for _ in range(5):
            self.assertEqual(alarm.check(values(majfault_per_s=500), 10), [])
        self.assertEqual(alarm.check(values(majfault_per_s=499), 10), [])  # 끊기면 처음부터 센다
        for _ in range(5):
            self.assertEqual(alarm.check(values(majfault_per_s=900), 10), [])

        self.assertEqual(len(alarm.check(values(majfault_per_s=900), 10)), 1)

    def test_nw2_low_memory_is_immediate(self):
        alarm = node_watch.Alarm()

        self.assertEqual(alarm.check(values(available_mb=100), 10), [])
        self.assertEqual(len(alarm.check(values(available_mb=99), 10)), 1)

    def test_nw2_marks_the_line_where_the_alarm_starts(self):
        write_proc(self.proc)
        now, sleeps = [1000.0], []

        def sleep(seconds):
            if len(sleeps) == 6:
                raise KeyboardInterrupt
            sleeps.append(seconds)
            now[0] += seconds
            write_proc(self.proc, majfault=500 + 6000 * len(sleeps))  # 초당 600

        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            code = node_watch.main(["--proc", str(self.proc), "--interval", "10"], sleep=sleep, clock=lambda: now[0])

        lines = out.getvalue().splitlines()
        self.assertEqual(code, 0)
        self.assertEqual([line for line in lines if "중단" in line], lines[-1:])


if __name__ == "__main__":
    unittest.main()
