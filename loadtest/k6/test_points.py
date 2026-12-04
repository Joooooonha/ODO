#!/usr/bin/env python3
"""analyze.py --point의 테스트. InternalDocs/Spec/13_LoadTest_spec.md의 "밤 측정"의 검증 PA1~PA3.

실행: loadtest/k6에서 python3 -m unittest
"""

import contextlib
import io
import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import analyze  # noqa: E402
from test_analyze import T0, Run, key  # noqa: E402

CREATE = ("POST", "/api/teams/{teamId}/schedules")
PARTICIPANTS = ("GET", "/api/schedules/{scheduleId}/participants")
WINDOWS = [
    {"name": "10명", "rule": "record", "from": "0s", "to": "100s"},
    {"name": "200명", "rule": "record", "from": "100s", "to": "200s"},
]


class PointsTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.dir = Path(temp.name)

    def run_rows(self):
        run = Run()
        run.req(CREATE, 10, ts=T0, scenario="size_10")
        run.req(CREATE, 30, ts=T0 + 50, n=2, scenario="size_10")
        run.req(CREATE, 400, ts=T0 + 150, n=3, scenario="size_200")
        run.req(CREATE, 0, status=503, ts=T0 + 160, scenario="size_200")
        return run

    def write(self, run):
        run.rows["points"] = run.rows["individual"]
        run.write(self.dir, roles=("points",))

    def main(self, config, extra=("--point", "P3")):
        path = self.dir / "config.json"
        path.write_text(json.dumps(config), encoding="utf-8")
        out = io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(io.StringIO()):
            code = analyze.main([str(self.dir), "--config", str(path), *extra])
        return code, out.getvalue()

    def test_pa1_reads_points_csv_by_configured_windows(self):
        self.write(self.run_rows())

        result = analyze.analyze(self.dir, windows=WINDOWS, point="P3")

        self.assertEqual(result["start"], T0)
        first, second = result["windows"]
        self.assertEqual(first["apis"][key(CREATE)]["count"], 3)
        self.assertEqual(first["apis"][key(CREATE)]["failures"], 0)
        self.assertAlmostEqual(first["apis"][key(CREATE)]["p50"], 30)
        self.assertEqual(second["apis"][key(CREATE)]["count"], 4)
        self.assertEqual(second["apis"][key(CREATE)]["failures"], 1)
        self.assertAlmostEqual(second["apis"][key(CREATE)]["p95"], 400)
        self.assertAlmostEqual(second["apis"][key(CREATE)]["p99"], 400)
        code, out = self.main({"points": {"P3": {"windows": WINDOWS}}})
        self.assertEqual(code, 0)
        self.assertIn("200명", out)

    def test_pa2_participants_is_counted_apart(self):
        run = self.run_rows().req(PARTICIPANTS, 20, ts=T0 + 20, n=4, scenario="p6")
        self.write(run)

        first = analyze.analyze(self.dir, windows=WINDOWS, point="P6")["windows"][0]

        self.assertEqual(list(first["apis"]), [key(CREATE)])
        self.assertEqual(first["excluded"][PARTICIPANTS[1]], {"count": 4, "failures": 0})

    def test_pa3_input_errors_end_with_2(self):
        good = {"points": {"P3": {"windows": WINDOWS}}}
        self.assertEqual(self.main(good)[0], 2)  # points.csv가 없다
        self.write(self.run_rows())
        self.assertEqual(self.main({"points": {"P3": {}}})[0], 2)  # 구간이 없다
        self.assertEqual(self.main(good, ("--point", "P9"))[0], 2)  # 설정에 없는 지점
        self.assertEqual(self.main(good, ("--point", "P3", "--baseline"))[0], 2)
        with contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(analyze.main([str(self.dir), "--point", "P3"]), 2)  # 설정 파일이 없다


if __name__ == "__main__":
    unittest.main()
