"""주간·월간 — 그 주(달)에 실제로 무엇이 움직였나. 대시보드의 중심축이다(2026-12-06 Dylan: "결국 To-do 와
진행 상태, 주간·월간이 중요하다").

무엇을 세는가
  To-do 흐름   신규(그 기간에 열림) · 종결(그 기간에 닫힘 = 결정) · 기말 열림 · 이월(기간 전부터 열려 있고 아직 열림) · 마감 지남
  진행         사람별 일일보고 — 한 일(기간 전체) · 진행 중 / 다음 / 막힘 / 지원 요청(기간 안의 가장 최근 보고)
  캠페인       런칭 · 종료 (캠페인 레지스트리의 날짜)
  활동         날짜별 사람 발화 수 · 일일보고 제출자 수

세는 법 (lark-weekly-analysis §3 승계)
  - system 발화와 작성자 미상은 발화가 아니다.
  - 기록 없음의 세 얼굴을 섞지 않는다: 오늘 이후 날짜는 '미도래'(None), 지나간 날의 0 은 무활동.
  - 종결일·개설일이 기록되지 않은 항목은 날짜를 짐작하지 않고 따로 센다(`unknown_*`).
  - 주는 월요일 시작, 주 ID 는 예약 루틴과 같은 `2026-W39_0921-0927`.
"""

from __future__ import annotations

import datetime as dt
from collections import defaultdict

OPEN = {"todo", "review", "blocked"}
MAX_WEEKS = 16
MAX_MONTHS = 12


def week_start(d: dt.date) -> dt.date:
    return d - dt.timedelta(days=d.weekday())


def week_id(d: dt.date) -> str:
    """예약 루틴 lark_store.week_id 와 같은 모양: ISO 주차 + 월~일 날짜 범위."""
    s = week_start(d)
    e = s + dt.timedelta(days=6)
    y, w, _ = s.isocalendar()
    return f"{y}-W{w:02d}_{s:%m%d}-{e:%m%d}"


def _date(v) -> dt.date | None:
    if not v or not isinstance(v, str):
        return None
    try:
        return dt.date.fromisoformat(v[:10])
    except ValueError:
        return None


def _month_bounds(d: dt.date) -> tuple[dt.date, dt.date]:
    start = d.replace(day=1)
    nxt = (start + dt.timedelta(days=32)).replace(day=1)
    return start, nxt - dt.timedelta(days=1)


def _dedup(items, limit):
    seen, out = set(), []
    for i in items:
        k = i.strip()
        if k and k not in seen:
            seen.add(k)
            out.append(k)
    return out[:limit]


def _day_state(d, today, coverage):
    """미도래 · 관측(훑었다) · 부분(일부 방 실패) · 미확보(수집 기록 없음) · 모름(수집 기록이 아예 없는 데이터)."""
    if d > today:
        return "future"
    if coverage is None:
        return "unknown"
    c = coverage.get(d.isoformat())
    if not c or not c.get("swept"):
        return "unseen"
    return "partial" if c.get("failed") else "observed"


def _period(kind, pid, label, start, end, today, *, todos, messages, reports_by_person, campaigns, report_ids, coverage=None):
    days = [(start + dt.timedelta(days=i)) for i in range((end - start).days + 1)]

    # ── To-do 흐름 ──
    opened, closed, open_end, carried, overdue_end, unknown_closed = [], [], [], [], [], 0
    by_area = defaultdict(lambda: {"opened": 0, "closed": 0, "open": 0, "overdue": 0})
    by_actor = defaultdict(int)
    cut = min(end, today)  # 진행 중인 기간은 오늘까지만 본다
    for t in todos:
        o = _date(t.get("opened"))
        c = _date(t.get("closed_at"))
        is_closed = t["board_status"] not in OPEN
        area = t.get("area") or "미분류"
        if o and start <= o <= cut:  # 오늘 이후 날짜는 미도래 — 신규로 세지 않는다
            opened.append(t["id"])
            by_area[area]["opened"] += 1
        if is_closed and c and start <= c <= cut:
            closed.append({"id": t["id"], "title": t["title"], "outcome": t.get("outcome"), "closed_at": c.isoformat(),
                           "resolution": t.get("resolution"), "owner": t.get("owner"), "area": area})
            by_area[area]["closed"] += 1
        if not o or o > cut:
            continue
        if is_closed and not c:
            unknown_closed += 1  # 열렸다 닫혔는데 언제 닫혔는지 모른다 — 기말 열림에 넣지도 빼지도 않는다
            continue
        still_open = not is_closed or (c and c > cut)
        if not still_open:
            continue
        due = _date(t.get("due"))
        item = {"id": t["id"], "title": t["title"], "status": t["board_status"] if not is_closed else "todo",
                "owner": t.get("owner"), "opened": o.isoformat(), "age_days": (cut - o).days,
                "due": t.get("due"), "overdue_days": (cut - due).days if due and due < cut else None,
                "kind": t.get("kind"), "area": area, "actor": t.get("actor"), "campaign": t.get("campaign"),
                "priority": t.get("priority"), "priority_why": t.get("priority_why", [])}
        open_end.append(item)
        by_area[area]["open"] += 1
        by_actor[item["actor"] or "실무 진행"] += 1
        if o < start:
            carried.append(t["id"])
        if item["overdue_days"]:
            overdue_end.append(t["id"])
            by_area[area]["overdue"] += 1
    # 회사 우선순위 순 (점수가 없으면 마감 지남·오래된 순)
    open_end.sort(key=lambda i: (-(i["priority"] or 0), -(i["overdue_days"] or 0), -i["age_days"]))

    # ── 활동 ──
    per_day = defaultdict(int)
    people = set()
    for m in messages:
        d = _date(m.get("date"))
        if d and start <= d <= end:
            per_day[d] += 1
            people.add(m["author"])

    # ── 진행: 사람별 일일보고 ──
    progress = []
    reporters_by_day = defaultdict(set)
    for name, reports in reports_by_person.items():
        mine = [r for r in reports if (d := _date(r.get("date"))) and start <= d <= end]
        if not mine:
            continue
        mine.sort(key=lambda r: r.get("ts") or r.get("date") or "")
        for r in mine:
            reporters_by_day[_date(r["date"])].add(name)
        last = mine[-1]
        progress.append({
            "name": name,
            "report_days": len({r["date"] for r in mine}),
            "last_report": last["date"],
            "done": _dedup([i for r in mine for i in r.get("today", [])], 14),
            "doing": _dedup(last.get("doing", []), 10),
            "next": _dedup(last.get("next", []), 8),
            "blocked": _dedup(last.get("blocked", []), 6),
            "support": _dedup(last.get("support", []), 6),
            "high": _dedup(last.get("actions", {}).get("high", []), 6),
        })
    progress.sort(key=lambda p: (-p["report_days"], p["name"]))

    activity = []
    for d in days:
        state = _day_state(d, today, coverage)
        # 미도래는 None. 미확보 날에 원문이 하나도 없으면 0 이 아니라 None — 못 거둔 날을 '조용한 날'로 그리지 않는다.
        unseen_empty = state == "unseen" and not per_day.get(d)
        activity.append({
            "date": d.isoformat(), "weekday": "월화수목금토일"[d.weekday()], "state": state,
            "messages": None if state == "future" or unseen_empty else per_day.get(d, 0),
            "reporters": None if state == "future" or unseen_empty else len(reporters_by_day.get(d, ())),
        })

    # ── 캠페인 ──
    launched = [c["name"] for c in campaigns if (d := _date(c.get("launch"))) and start <= d <= end]
    ended = [c["name"] for c in campaigns if (d := _date(c.get("end"))) and start <= d <= end]

    return {
        "kind": kind,
        "id": pid,
        "label": label,
        "start": start.isoformat(),
        "end": end.isoformat(),
        "current": start <= today <= end,
        "elapsed_days": max(0, min((today - start).days + 1, len(days))),
        "total_days": len(days),
        "todos": {
            "opened": len(opened),
            "closed": len(closed),
            "open_end": len(open_end),
            "carried": len(carried),
            "overdue": len(overdue_end),
            "unknown_closed": unknown_closed,
            "open_items": open_end[:40],
            "by_area": dict(sorted(by_area.items(), key=lambda kv: -(kv[1]["open"] + kv[1]["opened"]))),
            "by_actor": dict(by_actor),
        },
        "decisions": sorted(closed, key=lambda d: d["closed_at"], reverse=True),
        "progress": progress,
        "activity": activity,
        "totals": {
            "messages": sum(per_day.values()),
            "active_people": len(people),
            "reporters": len({p["name"] for p in progress}),
            "report_days": sum(p["report_days"] for p in progress),
            # 수집 커버리지 — 이게 비면 위 숫자들은 '그 기간 전체'가 아니다
            "observed_days": sum(1 for a in activity if a["state"] in ("observed", "partial")),
            "partial_days": sum(1 for a in activity if a["state"] == "partial"),
            "unseen_days": sum(1 for a in activity if a["state"] == "unseen"),
            "past_days": sum(1 for a in activity if a["state"] != "future"),
            "coverage_known": coverage is not None,
        },
        "campaigns": {"launched": launched, "ended": ended},
        "report": report_ids.get(pid),
    }


def build_periods(todos, messages, persons, campaigns, reports, today: dt.date, coverage: dict | None = None) -> dict:
    """주간(최근 16주)·월간(최근 12개월). todos 는 board_status 가 붙은 장부, messages 는 사람 발화."""
    human = [m for m in messages if m.get("type") != "system" and m.get("author") not in (None, "?", "system")]
    reports_by_person = {n: p.get("daily_reports", []) for n, p in persons.items()}
    dates = [d for d in (_date(m.get("date")) for m in human) if d] + [d for d in (_date(t.get("opened")) for t in todos) if d]
    # 리포트만 있는 기간도 목록에 둔다 — 주 ID 의 월요일, 월간의 1일
    for r in reports:
        if r["kind"] == "weekly" and r.get("date"):
            y, w = r["date"][:4], r["date"][6:8]
            if y.isdigit() and w.isdigit():
                dates.append(dt.date.fromisocalendar(int(y), int(w), 1))
        elif r["kind"] == "monthly" and _date(f"{r.get('date')}-01"):
            dates.append(_date(f"{r['date']}-01"))
    first = min([d for d in dates if d <= today], default=today)

    weekly_ids = {r["date"]: r["id"] for r in reports if r["kind"] == "weekly" and r.get("date")}
    monthly_ids = {r["date"]: r["id"] for r in reports if r["kind"] == "monthly" and r.get("date")}
    common = dict(todos=todos, messages=human, reports_by_person=reports_by_person, campaigns=campaigns, coverage=coverage)

    weeks, s = [], week_start(today)
    while len(weeks) < MAX_WEEKS and s + dt.timedelta(days=6) >= week_start(first):
        e = s + dt.timedelta(days=6)
        y, w, _ = s.isocalendar()
        label = f"{y} W{w:02d} · {s.month}/{s.day}–{e.month}/{e.day}"
        weeks.append(_period("week", week_id(s), label, s, e, today, report_ids=weekly_ids, **common))
        s -= dt.timedelta(days=7)

    months, m = [], today.replace(day=1)
    while len(months) < MAX_MONTHS and m >= first.replace(day=1):
        s, e = _month_bounds(m)
        months.append(_period("month", f"{s:%Y-%m}", f"{s.year}년 {s.month}월", s, e, today, report_ids=monthly_ids, **common))
        m = (s - dt.timedelta(days=1)).replace(day=1)

    return {"weeks": weeks, "months": months}
