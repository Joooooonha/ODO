#!/usr/bin/env python3
"""analyze.py의 테스트. InternalDocs/Spec/13_LoadTest_spec.md의 "분석 스크립트" AN1~AN22.

실행: loadtest/k6에서 python3 -m unittest
"""

import contextlib
import csv
import gzip
import io
import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import analyze  # noqa: E402

HEADER = "metric_name,timestamp,metric_value,check,error_code,expected_response,method,name,scenario,status,extra_tags,metadata"
ROLES = ("individual", "group", "manager", "stream")
SCENARIO = {"individual": "flows", "group": "group", "manager": "manage", "stream": "stream", "baseline": "baseline"}
T0 = 1_800_000_000

HOME = ("GET", "/api/home")
PLAY = ("POST", "/api/practice-videos/{id}/plays")
VOTE = ("POST", "/api/schedules/{scheduleId}/votes")

GROUPS = {
    "A": [
        ("GET", "/api/home"),
        ("GET", "/api/schedules/{scheduleId}"),
        ("GET", "/api/teams/{teamId}/schedules"),
        ("GET", "/api/notifications"),
        ("GET", "/api/practice-videos/{id}"),
        ("GET", "/api/performances/{performanceId}/practice-videos"),
        ("GET", "/api/practice-videos/{id}/threads"),
        ("GET", "/api/vote-requests/{requestId}"),
        ("GET", "/api/me"),
        ("GET", "/api/teams/{teamId}"),
    ],
    "B": [
        ("POST", "/api/schedules/{scheduleId}/votes"),
        ("POST", "/api/practice-videos/{id}/threads"),
        ("POST", "/api/practice-video-threads/{threadId}/comments"),
        ("POST", "/api/teams/{teamId}/schedules"),
        ("PUT", "/api/schedules/{scheduleId}"),
        ("POST", "/api/performances/{performanceId}/practice-videos"),
        ("POST", "/api/practice-videos/{id}/upload-completion"),
    ],
    "C": [
        ("POST", "/api/practice-videos/{id}/plays"),
        ("GET", "/api/notifications/unseen"),
        ("PUT", "/api/practice-videos/{id}/views/me"),
        ("PUT", "/api/notifications/opened"),
    ],
}


def key(api):
    return f"{api[0]} {api[1]}"


class Run:
    """k6가 남기는 모양의 CSV를 역할별로 모은다."""

    def __init__(self):
        self.rows = {role: [] for role in ROLES + ("baseline",)}

    def req(self, api, ms, status=200, n=1, ts=T0 + 10, role="individual", scenario=None):
        method, name = api
        scenario = scenario or SCENARIO[role]
        expected = "false" if status == 0 or status >= 400 else "true"
        for _ in range(n):
            # k6는 요청 하나에 여러 줄을 남긴다. 요청을 두 번 세면 안 된다
            for metric, value in (("http_reqs", 1), ("http_req_duration", ms)):
                self.rows[role].append(
                    [metric, ts, f"{value:.6f}", "", "", expected, method, name, scenario, status, f"role={role}", ""])
        return self

    def metric(self, metric, value, ts=T0 + 10, role="individual", scenario=None):
        scenario = scenario or SCENARIO[role]
        self.rows[role].append(
            [metric, ts, f"{value:.6f}", "", "", "", "", "", scenario, "", f"role={role}", ""])
        return self

    def delivery(self, ms=100, n=1, ts=T0 + 10):
        for _ in range(n):
            self.metric("odo_notification_delivery", ms, ts=ts, role="stream")
        return self

    def write(self, directory, gz=False, roles=ROLES):
        directory = Path(directory)
        for role in roles:
            path = directory / (f"{role}.csv.gz" if gz else f"{role}.csv")
            opener = gzip.open if gz else open
            with opener(path, "wt", newline="", encoding="utf-8") as f:
                writer = csv.writer(f)
                writer.writerow(HEADER.split(","))
                writer.writerows(self.rows[role])
        return directory


def window(rule, name=None, start="0s", end="100s"):
    return {"name": name or rule, "rule": rule, "from": start, "to": end}


class Base(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.dir = Path(temp.name)

    def fresh_dir(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        return Path(temp.name)

    def judge(self, run, rule):
        """구간 하나(0~100초)를 판정한 결과."""
        directory = run.write(self.fresh_dir())
        return analyze.analyze(directory, windows=[window(rule)], start=T0)["windows"][0]

    def main(self, run, windows=None, extra=(), roles=ROLES, gz=False):
        directory = run.write(self.fresh_dir(), roles=roles, gz=gz)
        args = [str(directory)]
        if windows is not None:
            config = directory / "config.json"
            config.write_text(json.dumps({"analysis": {"windows": windows}}), encoding="utf-8")
            args += ["--config", str(config), "--start", str(T0)]
        args += list(extra)
        with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
            return analyze.main(args)


class ReadingTest(Base):
    def test_an1_reads_rows_written_by_k6_2_3_0(self):
        # grafana/k6:2.3.0 --out csv가 실제로 쓴 줄
        individual = [
            "http_reqs,1796372849,1.000000,,1212,false,GET,/api/me,prep,0,step=x=1&role=individual,",
            "http_req_duration,1796372849,0.000000,,1212,false,GET,/api/me,prep,0,step=x=1&role=individual,",
            "http_reqs,1796372851,1.000000,,1212,false,GET,/api/me,flows,0,step=x=1&role=individual,",
            "http_req_duration,1796372851,0.000000,,1212,false,GET,/api/me,flows,0,step=x=1&role=individual,",
            "http_req_sending,1796372851,0.000000,,1212,false,GET,/api/me,flows,0,step=x=1&role=individual,",
            "http_req_duration,1796372851,0.000000,,1212,false,GET,/api/me,flows,0,role=individual&step=x=1,",
            "checks,1796372851,0.000000,ok,,,,,flows,,role=individual,",
            "dropped_iterations,1796372851,1.000000,,,,,,flows,,role=individual,",
            "odo_stream_gaps,1796372851,0.000000,,,,,,flows,,role=individual,",
            "vus,1796372850,0.000000,,,,,,,,role=individual,",
        ]
        stream = ["odo_notification_delivery,1796372851,123.456000,,,,,,flows,,role=individual,"]
        for role, lines in (("individual", individual), ("group", []), ("manager", []), ("stream", stream)):
            (self.dir / f"{role}.csv").write_text("\n".join([HEADER, *lines]) + "\n", encoding="utf-8")

        result = analyze.analyze(self.dir)

        self.assertEqual(result["start"], 1796372851)
        only = result["windows"][0]
        self.assertEqual(list(only["apis"]), ["GET /api/me"])
        self.assertEqual(only["apis"]["GET /api/me"]["count"], 2)
        self.assertEqual(only["apis"]["GET /api/me"]["failures"], 2)
        self.assertEqual(only["dropped"], 1)
        self.assertEqual(only["stream_gaps"], 0)
        self.assertEqual(only["delivery"]["count"], 1)
        self.assertAlmostEqual(only["delivery"]["p50"], 123.456)

    def test_an2_merges_roles_per_api_with_groups_and_excludes_prep(self):
        run = Run().delivery()
        for apis in GROUPS.values():
            for api in apis:
                run.req(api, 10)
        run.req(HOME, 10, n=2, role="group").req(HOME, 10, n=3, role="manager")
        run.req(HOME, 10, n=50, scenario="prep")

        apis = self.judge(run, "steady")["apis"]

        for group, members in GROUPS.items():
            for api in members:
                self.assertEqual(apis[key(api)]["group"], group, key(api))
        self.assertEqual(len(apis), sum(len(members) for members in GROUPS.values()))
        self.assertEqual(apis[key(HOME)]["count"], 6)

    def test_an3_percentiles_use_linear_interpolation(self):
        run = Run().delivery()
        for ms in range(1, 101):
            run.req(HOME, ms)

        home = self.judge(run, "steady")["apis"][key(HOME)]

        self.assertAlmostEqual(home["p50"], 50.5)
        self.assertAlmostEqual(home["p95"], 95.05)
        self.assertAlmostEqual(home["p99"], 99.01)

    def test_an4_failures_are_status_0_or_400_and_above_and_latency_uses_successes(self):
        run = Run().delivery()
        for status in (200, 201, 202, 204):
            run.req(HOME, 100, status=status)
        for status in (0, 400, 404, 500, 503):
            run.req(HOME, 0 if status == 0 else 30000, status=status)

        home = self.judge(run, "steady")["apis"][key(HOME)]

        self.assertEqual(home["count"], 9)
        self.assertEqual(home["failures"], 5)
        self.assertAlmostEqual(home["failure_rate"], 5 / 9)
        self.assertAlmostEqual(home["p50"], 100)
        self.assertAlmostEqual(home["p99"], 100)

    def test_an5_refresh_storage_upload_and_stream_are_counted_apart(self):
        refresh = ("POST", "/api/auth/refresh")
        storage = ("PUT", "storage-upload")
        stream = ("GET", "/api/notifications/stream")
        run = Run().delivery().req(HOME, 100)
        run.req(refresh, 9000, status=503, n=2).req(storage, 9000, status=0, role="manager")
        run.req(stream, 9000, status=0, role="stream")

        only = self.judge(run, "steady")

        self.assertEqual(list(only["apis"]), [key(HOME)])
        self.assertEqual(only["excluded"]["/api/auth/refresh"], {"count": 2, "failures": 2})
        self.assertEqual(only["excluded"]["storage-upload"], {"count": 1, "failures": 1})
        self.assertEqual(only["excluded"]["/api/notifications/stream"], {"count": 1, "failures": 1})
        self.assertEqual(only["requests"], 1)
        self.assertEqual(only["verdict"], "pass")

    def test_an6_window_bounds_and_load_start(self):
        run = Run()
        run.req(("POST", "/api/auth/refresh"), 10, ts=T0 - 100, role="stream")
        run.req(HOME, 10, ts=T0 - 50, scenario="prep")
        run.req(HOME, 10, ts=T0 + 9, role="group")
        run.req(HOME, 10, ts=T0)
        run.req(HOME, 10, ts=T0 + 10, role="manager")
        directory = run.write(self.dir)
        windows = [window("record", end="10s")]

        detected = analyze.analyze(directory, windows=windows)
        moved = analyze.analyze(directory, windows=windows, start=T0 + 5)

        self.assertEqual(detected["start"], T0)
        self.assertEqual(detected["windows"][0]["apis"][key(HOME)]["count"], 2)
        self.assertEqual(moved["start"], T0 + 5)
        self.assertEqual(moved["windows"][0]["apis"][key(HOME)]["count"], 2)


class VerdictTest(Base):
    def verdict(self, run, rule):
        return self.judge(run, rule)["verdict"]

    def test_an7_steady_latency_boundaries(self):
        at_limit = Run().delivery().req(HOME, 280, n=99).req(HOME, 730, n=2)
        over_p95 = Run().delivery().req(HOME, 281, n=101)
        over_p99 = Run().delivery().req(HOME, 280, n=99).req(HOME, 731, n=2)
        slow_write = Run().delivery().req(VOTE, 281, status=202, n=101)

        self.assertEqual(self.verdict(at_limit, "steady"), "pass")
        self.assertEqual(self.verdict(over_p95, "steady"), "fail")
        self.assertEqual(self.verdict(over_p99, "steady"), "fail")
        self.assertEqual(self.verdict(slow_write, "steady"), "fail")

    def test_an8_steady_failure_rate_boundary(self):
        exactly = Run().delivery().req(HOME, 100, n=999).req(HOME, 100, status=503)
        below = Run().delivery().req(HOME, 100, n=1000).req(HOME, 100, status=503)
        background = Run().delivery().req(PLAY, 100, status=204, n=999).req(PLAY, 100, status=503)

        self.assertEqual(self.verdict(exactly, "steady"), "fail")
        self.assertEqual(self.verdict(below, "steady"), "pass")
        self.assertEqual(self.verdict(background, "steady"), "fail")

    def test_an9_background_api_may_be_slow(self):
        run = Run().delivery().req(PLAY, 5000, status=204, n=100)

        self.assertEqual(self.verdict(run, "steady"), "pass")
        self.assertEqual(self.verdict(run, "peak"), "pass")

    def test_an10_peak_rules(self):
        one_failure = Run().delivery().req(HOME, 100, n=5000).req(HOME, 100, status=500)
        at_limit = Run().delivery().req(HOME, 1000, n=101)
        over = Run().delivery().req(HOME, 1001, n=101)
        slow_tail = Run().delivery().req(HOME, 100, n=99).req(HOME, 5000, n=2)

        self.assertEqual(self.verdict(one_failure, "peak"), "fail")
        self.assertEqual(self.verdict(at_limit, "peak"), "pass")
        self.assertEqual(self.verdict(over, "peak"), "fail")
        self.assertEqual(self.verdict(slow_tail, "peak"), "pass")

    def test_an11_notification_delivery(self):
        for rule in ("steady", "peak"):
            with self.subTest(rule=rule):
                at_limit = Run().req(HOME, 100).delivery(900, n=20).delivery(5000, ts=T0 + 200)
                over = Run().req(HOME, 100).delivery(901, n=20)
                missing = Run().req(HOME, 100)

                self.assertEqual(self.verdict(at_limit, rule), "pass")
                self.assertEqual(self.verdict(over, rule), "fail")
                self.assertEqual(self.verdict(missing, rule), "fail")

    def test_an12_dropped_iterations_and_login_failures(self):
        def base():
            return Run().delivery().req(HOME, 100)

        dropped = base().metric("dropped_iterations", 3)
        dropped_outside = base().metric("dropped_iterations", 3, ts=T0 + 200)
        login = base().metric("odo_login_failures", 1)

        invalid = self.judge(dropped, "steady")
        self.assertEqual(invalid["verdict"], "invalid")
        self.assertEqual(invalid["dropped"], 3)
        self.assertEqual(self.verdict(dropped_outside, "steady"), "pass")
        self.assertEqual(self.verdict(login, "steady"), "invalid")
        self.assertEqual(self.verdict(login, "peak"), "invalid")
        at_limit = self.judge(login, "limit")
        self.assertEqual(at_limit["verdict"], "pass")
        self.assertEqual(at_limit["login_failures"], 1)
        self.assertEqual(self.verdict(dropped, "limit"), "invalid")

    def test_an13_stream_gaps_fail(self):
        clean = Run().delivery().req(HOME, 100).metric("odo_stream_gaps", 0, role="stream")
        broken = Run().delivery().req(HOME, 100).metric("odo_stream_gaps", 1, role="stream")

        self.assertEqual(self.verdict(clean, "steady"), "pass")
        self.assertEqual(self.verdict(broken, "steady"), "fail")

    def test_an14_collapse(self):
        cases = {
            "전체 실패율 1%": (Run().req(HOME, 100, n=99).req(HOME, 100, status=503), True),
            "전체 실패율 1% 미만": (Run().req(HOME, 100, n=100).req(HOME, 100, status=503), False),
            "C의 실패도 전체에 든다": (Run().req(HOME, 100, n=99).req(PLAY, 0, status=0), True),
            "표본 100개의 p95 초과": (Run().req(HOME, 1001, n=100), True),
            "표본 99개는 빼기": (Run().req(HOME, 1001, n=99), False),
            "p95 1000은 아님": (Run().req(HOME, 1000, n=100), False),
            "C는 느려도 아님": (Run().req(PLAY, 5000, status=204, n=100), False),
        }
        for label, (run, collapsed) in cases.items():
            with self.subTest(label):
                self.assertIs(self.judge(run.delivery(), "limit")["collapsed"], collapsed)

    def test_an15_passed_throughput_is_last_of_the_unbroken_passes(self):
        run = Run()
        for index, ms in enumerate((100, 100, 500, 100)):
            ts = T0 + index * 100 + 10
            run.req(HOME, ms, n=200 + index * 100, ts=ts).delivery(ts=ts)
        windows = [window("limit", f"w{i + 1}", f"{i * 100}s", f"{(i + 1) * 100}s") for i in range(4)]
        directory = run.write(self.dir)

        passed = analyze.analyze(directory, windows=windows, start=T0)["passed_throughput"]
        none = analyze.analyze(directory, windows=windows[2:], start=T0)["passed_throughput"]

        self.assertEqual(passed["name"], "w2")
        self.assertAlmostEqual(passed["rps"], 3.0)
        self.assertIsNone(none)

    def test_an16_requests_per_second(self):
        run = Run().delivery(ts=T0 + 1).req(HOME, 10, n=50, ts=T0 + 5)
        run.req(("POST", "/api/auth/refresh"), 10, n=10, ts=T0 + 5)
        directory = run.write(self.dir)

        only = analyze.analyze(directory, windows=[window("record", end="10s")], start=T0)["windows"][0]

        self.assertEqual(only["requests"], 50)
        self.assertAlmostEqual(only["rps"], 5.0)

    def test_an22_judged_window_without_requests_fails(self):
        run = Run().delivery().req(("POST", "/api/auth/refresh"), 10)

        for rule in ("steady", "peak", "limit"):
            with self.subTest(rule):
                empty = self.judge(run, rule)
                self.assertEqual(empty["verdict"], "fail")
                self.assertIn("판정할 요청이 없다", empty["reasons"])
        self.assertEqual(self.judge(run, "record")["verdict"], "record")


class CommandTest(Base):
    def test_an17_input_errors_exit_2(self):
        good = Run().delivery().req(HOME, 100)
        unknown = Run().delivery().req(("GET", "/api/unknown"), 100)

        self.assertEqual(self.main(unknown, [window("steady")]), 2)
        self.assertEqual(self.main(good, [window("steady")], roles=("individual", "group", "manager")), 2)
        self.assertEqual(self.main(good, [window("fast")]), 2)

    def test_an18_exit_codes(self):
        good = Run().delivery().req(HOME, 100)
        slow = Run().delivery().req(HOME, 500)
        dropped = Run().delivery().req(HOME, 100).metric("dropped_iterations", 1)

        self.assertEqual(self.main(good, [window("steady")]), 0)
        self.assertEqual(self.main(slow, [window("steady")]), 1)
        self.assertEqual(self.main(dropped, [window("peak")]), 1)
        self.assertEqual(self.main(slow, [window("limit")]), 0)
        self.assertEqual(self.main(slow, [window("record")]), 0)

    def test_an19_without_windows_the_whole_load_is_only_recorded(self):
        run = Run().delivery(ts=T0 + 5)
        run.req(HOME, 5000, ts=T0).req(HOME, 5000, ts=T0 + 30).req(HOME, 10, ts=T0 - 5, scenario="prep")
        directory = run.write(self.dir)

        result = analyze.analyze(directory)

        self.assertEqual(len(result["windows"]), 1)
        only = result["windows"][0]
        self.assertEqual((only["name"], only["rule"], only["verdict"]), ("전체", "record", "record"))
        self.assertEqual(only["apis"][key(HOME)]["count"], 2)
        self.assertEqual(self.main(run), 0)

    def test_an20_reads_gzip(self):
        run = Run().delivery().req(HOME, 100, n=3)
        directory = run.write(self.dir, gz=True)

        only = analyze.analyze(directory, windows=[window("steady")], start=T0)["windows"][0]

        self.assertEqual(only["apis"][key(HOME)]["count"], 3)
        self.assertEqual(only["verdict"], "pass")

    def test_an21_baseline_reads_only_baseline_file(self):
        run = Run()
        run.req(HOME, 7, n=4, role="baseline").req(HOME, 900, n=9, role="baseline", scenario="warmup")
        directory = run.write(self.dir, roles=("baseline",))

        result = analyze.analyze(directory, baseline=True)

        only = result["windows"][0]
        self.assertEqual(only["rule"], "record")
        self.assertEqual(only["apis"][key(HOME)]["count"], 4)
        self.assertAlmostEqual(only["apis"][key(HOME)]["p95"], 7)
        self.assertEqual(self.main(run, extra=("--baseline",), roles=("baseline",)), 0)


if __name__ == "__main__":
    unittest.main()
