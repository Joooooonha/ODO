#!/usr/bin/env python3
"""watch.py --auto-stop의 테스트. InternalDocs/Spec/13_LoadTest_spec.md의 "재측정 준비"의 검증 WA1~WA6.

실행: loadtest/k6에서 python3 -m unittest
"""

import contextlib
import io
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import watch  # noqa: E402
from test_analyze import HEADER, HOME, Run  # noqa: E402
from test_watch import text  # noqa: E402

REFRESH = ("POST", "/api/auth/refresh")
UPLOAD = ("PUT", "storage-upload")


def ok():
    return Run().req(HOME, 100, n=10)


def failing():
    """실패가 꼭 10%."""
    return Run().req(HOME, 100, n=9).req(HOME, 100, status=0)


def empty():
    return Run()


class AutoStopTest(unittest.TestCase):
    def watch(self, batches, auto=True, running=None):
        """간격(30초)마다 batches를 하나씩 CSV에 더한다. 다 쓰면 사람이 Ctrl+C를 누른 것으로 끝낸다.
        돌려주는 값은 (끝나는 코드, 중단 명령을 부를 때까지 지난 간격 수의 목록, 지난 간격 수, 출력)."""
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        path = Path(temp.name) / "individual.csv"
        path.write_text(HEADER + "\n", encoding="utf-8")
        batches = list(batches)
        passed, stops, now = [], [], [1000.0]

        def sleep(seconds):
            if not batches:
                raise KeyboardInterrupt
            now[0] += seconds
            rows = batches.pop(0).rows["individual"]
            passed.append(rows)
            with open(path, "a", encoding="utf-8") as f:
                f.write(text(rows))

        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            code = watch.main(
                [temp.name] + (["--auto-stop"] if auto else []),
                sleep=sleep,
                clock=lambda: now[0],
                running=(lambda: True) if running is None else (lambda: running(len(passed))),
                stop=lambda: stops.append(len(passed)),
            )
        return code, stops, len(passed), out.getvalue()

    def test_wa1_stops_when_prep_refresh_keeps_failing(self):
        bad = Run().req(REFRESH, 100, n=9, scenario="prep").req(REFRESH, 100, status=401, scenario="prep")

        code, stops, passed, out = self.watch([bad, bad, ok()])

        self.assertEqual(code, 3)
        self.assertEqual(stops, [2])
        self.assertEqual(passed, 2)
        self.assertIn("자동 중단", out)

    def test_wa2_counts_requests_excluded_from_judgement(self):
        bad = Run().req(HOME, 100, n=9).req(UPLOAD, 100, status=500)

        code, stops, _, _ = self.watch([bad, bad])

        self.assertEqual(code, 3)
        self.assertEqual(stops, [2])

    def test_wa3_needs_two_bad_intervals_in_a_row(self):
        below = Run().req(HOME, 100, n=91).req(HOME, 100, status=0, n=9)  # 9%

        code, stops, passed, _ = self.watch([failing(), ok(), failing(), below, failing()])

        self.assertEqual(code, 0)
        self.assertEqual(stops, [])
        self.assertEqual(passed, 5)

    def test_wa4_stops_on_silence_only_after_load_started(self):
        prep = Run().req(REFRESH, 100, n=5, scenario="prep")

        code, stops, _, _ = self.watch(
            [prep, empty(), empty(), empty(), ok(), empty(), ok(), empty(), empty()])

        self.assertEqual(code, 3)
        self.assertEqual(stops, [9])

    def test_wa5_ends_without_stopping_when_k6_is_gone(self):
        code, stops, passed, _ = self.watch(
            [ok(), empty(), empty(), empty()], running=lambda n: n < 2)

        self.assertEqual(code, 0)
        self.assertEqual(stops, [])
        self.assertEqual(passed, 2)

    def test_wa6_never_stops_without_the_option(self):
        code, stops, passed, _ = self.watch([failing(), failing(), failing()], auto=False)

        self.assertEqual(code, 0)
        self.assertEqual(stops, [])
        self.assertEqual(passed, 3)


if __name__ == "__main__":
    unittest.main()
