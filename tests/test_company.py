"""company.py — 회사 관점 To-do 판정. 합성 항목만.

실행: python3 -m unittest discover -s tests
"""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "office"))

import company  # noqa: E402


class ActorTest(unittest.TestCase):
    def test_actor_from_kind_and_status_only(self):
        self.assertEqual(company.actor_of({"kind": "decision", "status": "todo"}), "경영 결정")
        self.assertEqual(company.actor_of({"kind": "work", "status": "review"}), "경영 결정")
        self.assertEqual(company.actor_of({"kind": "blocked", "status": "blocked"}), "외부 대기")
        self.assertEqual(company.actor_of({"kind": "hygiene", "status": "todo"}), "내부 관리")
        self.assertEqual(company.actor_of({"kind": "signal", "status": "todo"}), "내부 관리")
        self.assertEqual(company.actor_of({"kind": None, "status": "todo"}), "실무 진행")


class AreaTest(unittest.TestCase):
    def test_campaign_link_wins_over_words(self):
        c = company.classify({"title": "가상 리워드 금액 확정", "room": "진행중 - 가상 캠페인 A", "status": "todo"})
        self.assertEqual(c["area"], company.CAMPAIGN_AREA)
        self.assertEqual(c["campaign"], "가상 캠페인 A")
        self.assertEqual(c["area_why"], "캠페인 '가상 캠페인 A'")
        c = company.classify({"title": "x", "campaign": "가상 캠페인 B", "room": "실무팀", "status": "todo"})
        self.assertEqual(c["campaign"], "가상 캠페인 B")

    def test_word_rules_and_unclassified(self):
        self.assertEqual(company.classify({"title": "가상 API 키 회전 확인", "status": "todo"})["area"], "보안·리스크")
        self.assertEqual(company.classify({"title": "가상 정산표 검토", "status": "todo"})["area"], "정산·리워드")
        self.assertEqual(company.classify({"title": "가상 어드민 미구현 7건", "status": "todo"})["area"], "제품·개발")
        c = company.classify({"title": "가상 점심 메뉴", "room": "잡담", "status": "todo"})
        self.assertEqual((c["area"], c["area_why"]), ("미분류", "맞는 규칙 없음"))  # 짐작하지 않는다

    def test_config_replaces_word_rules(self):
        cfg = {"company": {"areas": [{"name": "가상 사업부", "words": ["점심"]}], "weights": {"area": {"가상 사업부": 99}}}}
        c = company.classify({"title": "가상 점심 메뉴", "status": "todo"}, cfg)
        self.assertEqual(c["area"], "가상 사업부")
        self.assertIn("가상 사업부 +99", c["priority_why"])
        self.assertEqual(company.classify({"title": "가상 정산표", "status": "todo"}, cfg)["area"], "미분류")  # 기본 규칙 대신


class PriorityTest(unittest.TestCase):
    def test_every_point_has_a_reason(self):
        c = company.classify({"title": "가상 정산 금액 확정", "kind": "decision", "status": "review", "overdue_days": 4, "age_days": 30})
        self.assertEqual(c["priority"], 40 + 15 + 12 + 10)
        self.assertEqual(c["priority_why"], ["경영 결정 +40", "정산·리워드 +15", "마감 4일 지남 +12", "30일째 열림 +10"])

    def test_due_soon_and_caps(self):
        soon = company.classify({"title": "x", "status": "todo", "due_in_days": 2, "age_days": 0})
        self.assertIn("마감 2일 남음 +15", soon["priority_why"])
        old = company.classify({"title": "x", "status": "todo", "overdue_days": 100, "age_days": 300})
        self.assertIn("마감 100일 지남 +30", old["priority_why"])  # 상한
        self.assertIn("300일째 열림 +20", old["priority_why"])

    def test_decision_outranks_routine_work(self):
        decision = company.classify({"title": "x", "kind": "decision", "status": "review", "age_days": 3})
        work = company.classify({"title": "x", "kind": "work", "status": "todo", "age_days": 3})
        self.assertGreater(decision["priority"], work["priority"])


if __name__ == "__main__":
    unittest.main()
