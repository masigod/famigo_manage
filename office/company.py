"""회사 관점의 To-do — 같은 장부를 "누가 움직여야 풀리나 · 어느 사업의 일인가 · 회사가 먼저 할 것"으로 본다.
(2026-12-06 Dylan: "회사 입장에서의 to-do 로 바라봐줘")

세 판정
  actor     누가 움직여야 풀리나 — 경영 결정 / 외부 대기 / 실무 진행 / 내부 관리
            장부의 kind·상태만 본다(문장 해석 없음): decision·review → 경영 결정, blocked → 외부 대기,
            hygiene·signal → 내부 관리, 나머지 → 실무 진행.
  area      어느 사업 영역인가 — 캠페인 링크(장부 campaign·캠페인 방)가 있으면 '캠페인·고객 프로젝트',
            없으면 제목·방 낱말 규칙. 어느 규칙에도 안 맞으면 '미분류'(짐작하지 않는다).
  priority  회사 우선순위 점수와 **이유 목록**. 점수는 판단이 아니라 정렬 도구다 — 이유를 같이 보여 준다.

규칙은 config/office.config.json 의 "company" 로 바꾼다:
  {"company": {"areas": [{"name": "…", "words": ["…"]}], "weights": {"actor": {...}, "area": {...}}}}
areas 를 주면 기본 낱말 규칙을 **대신**한다(캠페인 링크 규칙은 그대로).
"""

from __future__ import annotations

import re

ACTORS = ("경영 결정", "외부 대기", "실무 진행", "내부 관리")
CAMPAIGN_AREA = "캠페인·고객 프로젝트"
UNCLASSIFIED = "미분류"

# 기본 낱말 규칙 — 위에서부터 첫 일치. 브리핑에 실제로 오른 장부 주제(정산·리워드·견적·패널·어드민·보안 키·
# 알림톡·인수인계 등)를 보고 만든 일반 낱말이다. 고유명사(고객사·사람 이름)는 넣지 않는다.
DEFAULT_AREAS = [
    {"name": "보안·리스크", "words": ["보안", "키 회전", "api 키", "인증", "해킹", "노출", "개인정보", "유출", "권한", "취약"]},
    {"name": "정산·리워드", "words": ["정산", "리워드", "지급", "금액", "견적", "비용", "산정", "결제 대금", "세금", "계약"]},
    {"name": "회원풀·패널", "words": ["패널", "회원", "모집", "회원풀", "응답률", "참여자", "가입"]},
    {"name": "제품·개발", "words": ["개발", "로그인", "배포", "api", "어드민", "관리자 화면", "앱", "기능", "버그", "결제", "pg", "서버", "알림톡", "템플릿"]},
    {"name": "콘텐츠·마케팅", "words": ["콘텐츠", "인스타", "영상", "드라마", "홍보", "포스터", "커뮤니티", "sns", "카드뉴스", "광고"]},
    {"name": "영업·고객 응대", "words": ["인바운드", "고객사", "제안", "미팅", "회신", "문의", "협업"]},
    {"name": "운영·내부", "words": ["인수인계", "근태", "방 이름", "접두사", "정리", "프로세스", "규칙", "문서"]},
]

DEFAULT_WEIGHTS = {
    # 누가 움직여야 하나 — 경영 결정은 회사 전체를 묶는다
    "actor": {"경영 결정": 40, "외부 대기": 25, "실무 진행": 20, "내부 관리": 5},
    # 영역 — 보안·돈·고객 약속은 늦을수록 비싸다
    "area": {"보안·리스크": 25, "정산·리워드": 15, CAMPAIGN_AREA: 12, "영업·고객 응대": 10},
}

STAGE_PREFIX_RE = re.compile(r"^\s*(준비중|진행중|대기|종료|Cancel|완료)(\([^)]*\))?\s*[-–—:]?\s*", re.I)


def actor_of(t: dict) -> str:
    kind, status = (t.get("kind") or "").lower(), t.get("status") or t.get("board_status")
    if kind == "decision" or status == "review":
        return "경영 결정"
    if kind == "blocked" or status == "blocked":
        return "외부 대기"
    if kind in {"hygiene", "signal"}:
        return "내부 관리"
    return "실무 진행"


def campaign_of(t: dict) -> str | None:
    """장부의 campaign 필드, 아니면 캠페인 방(상태 접두사가 붙은 방)의 이름. 둘 다 없으면 None."""
    if t.get("campaign"):
        return t["campaign"]
    room = t.get("room") or ""
    m = STAGE_PREFIX_RE.match(room)
    return room[m.end():].strip() or None if m else None


def area_of(t: dict, areas: list[dict]) -> tuple[str, str]:
    """(영역, 근거). 근거는 화면에 그대로 보인다."""
    camp = campaign_of(t)
    if camp:
        return CAMPAIGN_AREA, f"캠페인 '{camp}'"
    hay = " ".join(filter(None, [t.get("title"), t.get("room")])).lower()
    for a in areas:
        for w in a.get("words", []):
            if w and w.lower() in hay:
                return a["name"], f"낱말 '{w}'"
    return UNCLASSIFIED, "맞는 규칙 없음"


def priority_of(t: dict, actor: str, area: str, weights: dict) -> tuple[int, list[str]]:
    score, why = 0, []
    a = weights["actor"].get(actor, 0)
    score += a
    why.append(f"{actor} +{a}")
    w = weights["area"].get(area, 0)
    if w:
        score += w
        why.append(f"{area} +{w}")
    od = t.get("overdue_days")
    if od:
        add = min(30, 3 * od)
        score += add
        why.append(f"마감 {od}일 지남 +{add}")
    else:
        left = t.get("due_in_days")
        if left is not None and 0 <= left <= 3:
            score += 15
            why.append(f"마감 {left}일 남음 +15")
        elif left is not None and left <= 7:
            score += 8
            why.append(f"마감 {left}일 남음 +8")
    age = t.get("age_days")
    if age is not None and age > 0:
        add = min(20, age // 3)
        if add:
            score += add
            why.append(f"{age}일째 열림 +{add}")
    return score, why


def rules(config: dict | None) -> tuple[list[dict], dict]:
    c = (config or {}).get("company") or {}
    areas = c.get("areas") if isinstance(c.get("areas"), list) and c.get("areas") else DEFAULT_AREAS
    weights = {k: {**DEFAULT_WEIGHTS[k], **((c.get("weights") or {}).get(k) or {})} for k in DEFAULT_WEIGHTS}
    return areas, weights


def classify(t: dict, config: dict | None = None) -> dict:
    """장부 항목 하나 → {actor, area, area_why, campaign, priority, priority_why}."""
    areas, weights = rules(config)
    actor = actor_of(t)
    area, area_why = area_of(t, areas)
    score, why = priority_of(t, actor, area, weights)
    return {"actor": actor, "area": area, "area_why": area_why, "campaign": campaign_of(t), "priority": score, "priority_why": why}
