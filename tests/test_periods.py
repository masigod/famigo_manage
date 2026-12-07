"""periods.py — 주간·월간 집계. 손으로 셀 수 있는 합성 장면으로 숫자를 고정한다.

실행: python3 -m unittest discover -s tests
"""

import datetime as dt
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "office"))

import periods  # noqa: E402

TODAY = dt.date(2026, 9, 24)  # 목요일 — W39(9/21~9/27)의 나흘째


def todo(id, opened, status="todo", closed_at=None, due=None, **kw):
    return {"id": id, "title": f"가상 {id}", "opened": opened, "board_status": status, "closed_at": closed_at,
            "due": due, "outcome": {"done": "결정·완료", "archived": "판정 정정·대체"}.get(status), **kw}


TODOS = [
    todo("A", "2026-09-10"),                                   # 지난주 전부터 열림 → W39 이월
    todo("B", "2026-09-22", due="2026-09-23"),                 # W39 신규, 마감 지남 1일
    todo("C", "2026-09-15", "done", closed_at="2026-09-22", resolution="가상 결정"),  # W39 종결(결정)
    todo("D", "2026-09-16", "done", closed_at="2026-09-18"),   # W38 종결 — W39 에는 없다
    todo("E", "2026-09-17", "archived"),                       # 종결일 미기록
    todo("F", None),                                           # 개설일 미기록 — 흐름에 안 넣는다
    todo("G", "2026-09-26"),                                   # 미도래 날짜에 열림 — 오늘 기준으론 아직 없다
]
MESSAGES = [
    {"date": "2026-09-21", "author": "알파", "type": "text"},
    {"date": "2026-09-21", "author": "브라보", "type": "text"},
    {"date": "2026-09-23", "author": "알파", "type": "text"},
    {"date": "2026-09-23", "author": "?", "type": "text"},       # 작성자 미상 — 안 센다
    {"date": "2026-09-23", "author": "봇", "type": "system"},    # system — 안 센다
    {"date": "2026-09-15", "author": "알파", "type": "text"},
]
PERSONS = {
    "알파": {"daily_reports": [
        {"date": "2026-09-21", "ts": "2026-09-21T19:00", "today": ["가상 패널 정비"], "doing": ["옛 진행"], "next": [], "blocked": [], "support": [], "actions": {"high": []}},
        {"date": "2026-09-23", "ts": "2026-09-23T19:00", "today": ["가상 패널 정비", "가상 회신"], "doing": ["가상 캠페인 정리"],
         "next": ["가상 발송"], "blocked": ["가상 고객사 회신 없음"], "support": [], "actions": {"high": ["가상 기준 확정"]}},
    ]},
    "브라보": {"daily_reports": [{"date": "2026-09-14", "ts": "2026-09-14T19:00", "today": ["지난주 일"], "doing": [], "next": [], "blocked": [], "support": [], "actions": {}}]},
}
CAMPAIGNS = [{"name": "가상 캠페인 X", "launch": "2026-09-22", "end": None}, {"name": "가상 캠페인 Y", "launch": "2026-08-01", "end": "2026-09-30"}]
REPORTS = [{"kind": "weekly", "date": "2026-W38_0914-0920", "id": "reports/2026-W38_0914-0920/_weekly.md"},
           {"kind": "monthly", "date": "2026-08", "id": "reports/_monthly/2026-08_monthly.md"}]


class PeriodsTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.p = periods.build_periods(TODOS, MESSAGES, PERSONS, CAMPAIGNS, REPORTS, TODAY)
        cls.w39, cls.w38 = cls.p["weeks"][0], cls.p["weeks"][1]

    def test_week_id_matches_brief_routine(self):
        self.assertEqual(periods.week_id(dt.date(2026, 9, 24)), "2026-W39_0921-0927")
        self.assertEqual(self.w39["id"], "2026-W39_0921-0927")
        self.assertTrue(self.w39["current"])
        self.assertEqual(self.w39["elapsed_days"], 4)

    def test_todo_flow_this_week(self):
        t = self.w39["todos"]
        self.assertEqual(t["opened"], 1)            # B 만 — G(9/26 개설)는 오늘(9/24) 이후라 미도래
        self.assertEqual(t["closed"], 1)            # C
        self.assertEqual(t["carried"], 1)           # A
        self.assertEqual(t["overdue"], 1)           # B
        self.assertEqual(t["unknown_closed"], 1)    # E — 언제 닫혔는지 모른다
        self.assertEqual({i["id"] for i in t["open_items"]}, {"A", "B"})  # F(개설일 미기록)·G(오늘 이후) 제외
        self.assertEqual(t["open_items"][0]["id"], "B")  # 마감 지난 것이 맨 앞

    def test_closed_items_are_decisions_of_their_week(self):
        self.assertEqual([d["id"] for d in self.w39["decisions"]], ["C"])
        self.assertEqual(self.w39["decisions"][0]["resolution"], "가상 결정")
        self.assertEqual([d["id"] for d in self.w38["decisions"]], ["D"])

    def test_activity_future_days_are_not_zero(self):
        days = {a["date"]: a for a in self.w39["activity"]}
        self.assertEqual(days["2026-09-21"]["messages"], 2)
        self.assertEqual(days["2026-09-23"]["messages"], 1)   # 미상·system 제외
        self.assertEqual(days["2026-09-22"]["messages"], 0)   # 지난 날의 0 = 무활동
        self.assertIsNone(days["2026-09-25"]["messages"])     # 오늘 이후 = 미도래
        self.assertEqual(self.w39["totals"]["active_people"], 2)

    def test_progress_from_daily_reports(self):
        [alpha] = self.w39["progress"]                         # 브라보는 이 주 보고가 없다
        self.assertEqual(alpha["report_days"], 2)
        self.assertEqual(alpha["done"], ["가상 패널 정비", "가상 회신"])  # 주 전체의 한 일, 중복 제거
        self.assertEqual(alpha["doing"], ["가상 캠페인 정리"])           # 가장 최근 보고 기준
        self.assertEqual(alpha["blocked"], ["가상 고객사 회신 없음"])
        self.assertEqual(alpha["high"], ["가상 기준 확정"])

    def test_campaigns_and_report_links(self):
        self.assertEqual(self.w39["campaigns"]["launched"], ["가상 캠페인 X"])
        self.assertEqual(self.p["months"][0]["campaigns"]["ended"], ["가상 캠페인 Y"])
        self.assertEqual(self.w38["report"], "reports/2026-W38_0914-0920/_weekly.md")
        self.assertIsNone(self.w39["report"])
        self.assertEqual(self.p["months"][1]["report"], "reports/_monthly/2026-08_monthly.md")

    def test_month_rollup(self):
        sep = self.p["months"][0]
        self.assertEqual(sep["id"], "2026-09")
        self.assertEqual(sep["total_days"], 30)
        self.assertEqual(sep["todos"]["closed"], 2)   # C, D
        self.assertEqual(sep["totals"]["reporters"], 2)



class CoverageTest(unittest.TestCase):
    """수집 기록이 있으면: 훑은 날의 0 = 무활동, 기록 없는 날 = 미확보(None), 일부 실패 = 부분."""

    def test_day_states(self):
        cov = {"2026-09-21": {"swept": 73, "failed": 0}, "2026-09-22": {"swept": 73, "failed": 0},
               "2026-09-23": {"swept": 73, "failed": 2}}  # 9/24 는 기록 없음
        w = periods.build_periods(TODOS, MESSAGES, PERSONS, CAMPAIGNS, REPORTS, TODAY, coverage=cov)["weeks"][0]
        days = {a["date"]: a for a in w["activity"]}
        self.assertEqual((days["2026-09-22"]["state"], days["2026-09-22"]["messages"]), ("observed", 0))  # 검증된 0
        self.assertEqual(days["2026-09-23"]["state"], "partial")
        self.assertEqual((days["2026-09-24"]["state"], days["2026-09-24"]["messages"]), ("unseen", None))  # 0 이 아니다
        self.assertEqual(days["2026-09-25"]["state"], "future")
        t = w["totals"]
        self.assertEqual((t["observed_days"], t["partial_days"], t["unseen_days"], t["past_days"]), (3, 1, 1, 4))
        self.assertTrue(t["coverage_known"])

    def test_no_manifests_means_unknown_not_unseen(self):
        w = periods.build_periods(TODOS, MESSAGES, PERSONS, CAMPAIGNS, REPORTS, TODAY)["weeks"][0]
        self.assertEqual({a["state"] for a in w["activity"] if a["state"] != "future"}, {"unknown"})
        self.assertFalse(w["totals"]["coverage_known"])

    def test_load_coverage_reads_real_manifest_shape(self):
        import json
        import tempfile

        import build_insights
        with tempfile.TemporaryDirectory() as d:
            wk = Path(d) / "raw" / "2026-W41_1005-1011"
            wk.mkdir(parents=True)
            (wk / "_manifest.json").write_text(json.dumps({
                "week": "2026-W41_1005-1011", "range": ["2026-10-05", "2026-10-11"],
                "days": {"2026-10-05": {"swept": ["a"] * 73, "failed": [], "note": "", "coverage": "full", "written": "2026-10-06"},
                         "2026-10-06": {"swept": ["a"] * 70, "failed": ["b", "c"], "note": "", "coverage": "partial", "written": "2026-10-07"}}}))
            cov = build_insights.load_coverage(Path(d))
            self.assertEqual(cov["2026-10-05"], {"swept": 73, "failed": 0, "coverage": "full"})
            self.assertEqual(cov["2026-10-06"]["failed"], 2)
            self.assertIsNone(build_insights.load_coverage(Path(d) / "nothing"))


if __name__ == "__main__":
    unittest.main()
