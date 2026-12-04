#!/usr/bin/env python3
"""watch.py의 테스트. InternalDocs/Spec/13_LoadTest_spec.md의 "밤 측정"의 검증 WT1~WT3.

실행: loadtest/k6에서 python3 -m unittest
"""

import contextlib
import csv
import io
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import watch  # noqa: E402
from test_analyze import HEADER, HOME, PLAY, VOTE, Run  # noqa: E402


def text(rows):
    out = io.StringIO()
    csv.writer(out, lineterminator="\n").writerows(rows)
    return out.getvalue()


class WatchTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.dir = Path(temp.name)

    def start(self, role="individual", rows=()):
        (self.dir / f"{role}.csv").write_text(HEADER + "\n" + text(rows), encoding="utf-8")

    def append(self, content, role="individual"):
        with open(self.dir / f"{role}.csv", "a", encoding="utf-8") as f:
            f.write(content)

    def test_wt1_reports_only_new_complete_lines(self):
        self.start(rows=Run().req(HOME, 9000, status=500, n=50).rows["individual"])  # 감시를 켜기 전의 줄
        self.start("group")
        watcher = watch.Watcher(self.dir)

        run = Run().req(HOME, 100, n=17).req(HOME, 1500, n=2).req(HOME, 0, status=503)
        run.metric("dropped_iterations", 3)
        self.append(text(run.rows["individual"]))
        self.append(text(Run().req(PLAY, 6000, n=10, role="group").rows["group"]), "group")
        last = text(Run().req(HOME, 100).rows["individual"][1:])  # http_req_duration 한 줄
        self.append(last[:25])

        got = watcher.poll(30)

        self.assertEqual(got["requests"], 30)
        self.assertAlmostEqual(got["rps"], 1.0)
        self.assertAlmostEqual(got["failure_rate"], 1 / 30)
        self.assertAlmostEqual(got["slow_waited"], 2 / 19)  # 성공한 A, B 19건 중 2건
        self.assertAlmostEqual(got["very_slow"], 10 / 29)  # 성공한 29건 중 10건
        self.assertEqual(got["dropped"], 3)

        self.append(last[25:])
        got = watcher.poll(30)

        self.assertEqual(got["requests"], 1)
        self.assertEqual(got["dropped"], 0)

        got = watcher.poll(30)

        self.assertEqual(got["requests"], 0)
        self.assertIsNone(got["failure_rate"])
        self.assertIsNone(got["slow_waited"])
        self.assertIsNone(got["very_slow"])

    def test_wt1_fails_without_files(self):
        with contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(watch.main([str(self.dir)]), 2)

    def test_wt2_skips_prep_and_excluded_requests(self):
        self.start("points")
        watcher = watch.Watcher(self.dir)
        run = Run().req(HOME, 100, status=500, n=5, scenario="prep")
        for api in (("POST", "/api/auth/refresh"), ("PUT", "storage-upload"),
                    ("GET", "/api/notifications/stream"), ("GET", "/api/schedules/{scheduleId}/participants")):
            run.req(api, 9000, status=500, n=5)
        run.req(HOME, 100, n=2)
        self.append(text(run.rows["individual"]), "points")

        got = watcher.poll(30)

        self.assertEqual(got["requests"], 2)
        self.assertEqual(got["failure_rate"], 0)
        self.assertEqual(got["very_slow"], 0)

    def test_wt3_slow_share_counts_only_waited_apis(self):
        self.start()
        watcher = watch.Watcher(self.dir)
        run = Run().req(PLAY, 1001, n=6).req(HOME, 1000, n=3).req(VOTE, 1001).req(PLAY, 5001).req(HOME, 5000)
        self.append(text(run.rows["individual"]))

        got = watcher.poll(30)

        self.assertAlmostEqual(got["slow_waited"], 2 / 5)  # 홈 5000과 투표 1001. 홈 1000은 아니다
        self.assertAlmostEqual(got["very_slow"], 1 / 12)  # 재생 수 5001만. 홈 5000은 아니다


if __name__ == "__main__":
    unittest.main()
