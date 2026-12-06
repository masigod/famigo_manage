// 주간·월간 API 의 역할별 자르기 — 실행: node --test tests/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { periodsView, teamView } from "../dashboard/server.mjs";

const insights = {
  periods: {
    weeks: [{
      id: "2026-W39_0921-0927",
      todos: { opened: 1, closed: 1, open_end: 2, carried: 1, overdue: 1, unknown_closed: 0,
        open_items: [{ id: "T1", title: "원문 제목 SHOULD-NOT-LEAK", owner: "Alpha" }, { id: "T9", title: "보드에 없는 원문", owner: "Bravo" }] },
      decisions: [{ id: "T2", title: "원문 결정 제목", resolution: "게이트 밖 사유 SHOULD-NOT-LEAK", owner: "Alpha" }],
      progress: [{ name: "Alpha", blocked: ["알파의 막힘"] }, { name: "Bravo", blocked: [] }],
    }],
    months: [],
  },
};
const office = {
  generated_at: "2026-09-24T20:00:00+09:00", daily: null, counts: {}, hygiene: [],
  members: [{ key: "alpha", display_name: "Alpha", kind: "member" }, { key: "bravo", display_name: "Bravo", kind: "member" }],
  boards: { ledger: [{ id: "T1", title: "보드 제목", assignee: "alpha", status: "todo", overdue_days: 3 }], pipeline: [] },
  decisions: [{ id: "T2", title: "보드 결정 제목", resolution: "게이트 통과 사유", assignee: "alpha" }],
};

test("관리자는 주간 집계를 그대로 받는다", () => {
  const [w] = periodsView(insights, office, { person: "Alpha", role: "admin" }, "week");
  assert.equal(w.progress.length, 2);
  assert.equal(w.todos.open_items[0].title, "원문 제목 SHOULD-NOT-LEAK");
});

test("팀원은 자기 진행만, 제목·사유는 게이트 통과본만, 담당은 사무실 보드의 이름", () => {
  const [w] = periodsView(insights, office, { person: "Bravo", role: "member" }, "week");
  const raw = JSON.stringify(w);
  assert.ok(!raw.includes("SHOULD-NOT-LEAK"));
  assert.ok(!raw.includes("알파의 막힘")); // 남의 진행은 안 온다
  assert.deepEqual(w.progress.map((p) => p.name), ["Bravo"]);
  assert.equal(w.todos.open_items[0].title, "보드 제목");
  assert.equal(w.todos.open_items[0].owner, "Alpha"); // 보드에 보이는 담당 — '미기록'으로 거짓말하지 않는다
  assert.equal(w.todos.open_items[1].title, "(팀 보드에 없는 항목)");
  assert.equal(w.todos.open_items[1].owner, "Bravo"); // 본인 것은 본인 이름
  assert.equal(w.decisions[0].title, "보드 결정 제목");
  assert.equal(w.decisions[0].resolution, "게이트 통과 사유");
  assert.equal(w.todos.opened, 1); // 팀 집계 숫자는 그대로
});

test("팀 현황: 열린 일·마감 지남·결정 기록이 따로 온다", () => {
  const t = teamView(office);
  assert.deepEqual(t.overdue.map((x) => x.id), ["T1"]);
  assert.deepEqual(t.decision_log.map((x) => x.id), ["T2"]);
  assert.equal(t.open.length, 1);
});
