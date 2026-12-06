// Famigo Office 대시보드 — 화면 코드. page.mjs 가 한 페이지 안에 그대로 넣는다(외부 리소스 0).
// 규칙: Lark 원문·리포트는 전부 textContent 로만 그린다(HTML 로 해석하지 않는다 = XSS 차단).
// 중심축: 주간·월간 — To-do 흐름(신규·종결·이월·마감 지남)과 사람별 실제 진행. 종결된 일은 결정 기록으로.
"use strict";

const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;

// ── 작은 도구 ────────────────────────────────────────────────────────────────
const $ = (tag, props = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (k === "class") el.className = v;
    else if (k === "style") el.style.cssText = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null && v !== false) el.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat(Infinity)) if (kid !== null && kid !== undefined && kid !== false) el.append(kid instanceof Node ? kid : String(kid));
  return el;
};
const api = async (path) => {
  const r = await fetch(path, { credentials: "same-origin" });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(body.error || "HTTP " + r.status), { body, status: r.status });
  return body;
};
const view = document.getElementById("view");
const days = (n) => (n === null || n === undefined ? "미확인" : n + "일");
const initials = (name) => (name || "?").trim().slice(0, 1).toUpperCase();
const tag = (text, kind = "") => $("span", { class: "tag " + kind }, text);
const STATUS = { review: ["결정 대기", "warn"], blocked: ["막힘", "bad"], todo: ["할 일", "info"], done: ["완료", "ok"], archived: ["정정·대체", ""] };
const statusTag = (s) => tag(...(STATUS[s] || [s, ""]));

function toast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove("show"), 2200);
}

/** 숫자가 0 에서 목표까지 차오른다. */
function countUp(el, to, { suffix = "" } = {}) {
  if (to === null || to === undefined || Number.isNaN(Number(to))) { el.textContent = "—"; return el; }
  const target = Number(to);
  if (REDUCED || target === 0) { el.textContent = target + suffix; return el; }
  const start = performance.now(), dur = 900 + Math.min(700, target * 8);
  const step = (now) => {
    const t = Math.min(1, (now - start) / dur), e = 1 - Math.pow(1 - t, 4);
    el.textContent = Math.round(target * e) + suffix;
    if (t < 1) requestAnimationFrame(step);
  };
  el.textContent = "0" + suffix;
  requestAnimationFrame(step);
  return el;
}

/** 진행 고리(SVG). pct 0~1. */
function ring(pct, { size = 54, color = "var(--accent)", label = "" } = {}) {
  const r = size / 2 - 5, c = 2 * Math.PI * r;
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 " + size + " " + size);
  svg.setAttribute("class", "ring");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", label || Math.round(pct * 100) + "%");
  const mk = (cls) => { const e = document.createElementNS(ns, "circle"); e.setAttribute("cx", size / 2); e.setAttribute("cy", size / 2); e.setAttribute("r", r); e.setAttribute("class", cls); return e; };
  const bg = mk("bg"), fg = mk("fg");
  fg.style.stroke = color;
  fg.setAttribute("stroke-dasharray", c);
  fg.setAttribute("stroke-dashoffset", c);
  svg.append(bg, fg);
  requestAnimationFrame(() => requestAnimationFrame(() => fg.setAttribute("stroke-dashoffset", c * (1 - Math.max(0, Math.min(1, pct))))));
  return svg;
}

/** 카드가 포인터 쪽으로 살짝 기운다. */
function tilt(card) {
  if (REDUCED) return card;
  card.classList.add("tilt");
  card.addEventListener("pointermove", (e) => {
    const b = card.getBoundingClientRect();
    const x = (e.clientX - b.left) / b.width, y = (e.clientY - b.top) / b.height;
    card.style.transform = "perspective(900px) rotateX(" + ((0.5 - y) * 4).toFixed(2) + "deg) rotateY(" + ((x - 0.5) * 5).toFixed(2) + "deg) translateY(-2px)";
    card.style.setProperty("--mx", (x * 100).toFixed(1) + "%");
    card.style.setProperty("--my", (y * 100).toFixed(1) + "%");
  });
  card.addEventListener("pointerleave", () => { card.style.transform = ""; });
  return card;
}
const card = (props, ...kids) => tilt($("div", Object.assign({ class: "card reveal" }, props), ...kids));

/** 화면에 들어오는 순서대로 쌓인다. */
const observer = "IntersectionObserver" in window ? new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) { e.target.classList.add("in"); observer.unobserve(e.target); }
}, { rootMargin: "0px 0px -6% 0px" }) : null;
function reveal(root) {
  let i = 0;
  root.querySelectorAll(".reveal:not(.in)").forEach((el) => {
    el.style.setProperty("--i", String(i++ % 14));
    if (!observer || REDUCED) el.classList.add("in");
    // 아직 문서에 붙지 않은 요소는 붙은 다음 프레임에 관찰한다(떨어진 요소는 교차 판정이 안 된다)
    else if (el.isConnected) observer.observe(el);
    else requestAnimationFrame(() => (el.isConnected ? observer.observe(el) : el.classList.add("in")));
  });
}
/** replaceChildren 은 null 을 "null" 글자로 그린다 — 빈 자리를 걸러서 넣는다. */
function fill(el, ...kids) { el.replaceChildren(...kids.flat(Infinity).filter((k) => k !== null && k !== undefined && k !== false)); return el; }
function stagger(list) { list.forEach((el, i) => el.style.setProperty("--i", String(i))); return list; }

function show(...nodes) {
  const paint = () => { view.replaceChildren(...nodes.flat(Infinity).filter(Boolean)); reveal(view); };
  if (!REDUCED && document.startViewTransition) document.startViewTransition(paint); else paint();
}
const loading = () => view.replaceChildren($("div", { class: "skeleton" }), $("div", { class: "skeleton", style: "height:220px" }), $("div", { class: "skeleton" }));

function itemList(items, cls, limit = 6) {
  if (!items || !items.length) return null;
  const ul = $("ul", { class: "items " + cls });
  const paint = (n) => fill(ul, stagger(items.slice(0, n).map((t) => $("li", {}, t))), items.length > n ? $("li", { style: "list-style:none;padding-left:0" }, $("button", { class: "more-btn", onclick: () => paint(items.length) }, "+ " + (items.length - n) + "개 더")) : null);
  paint(limit);
  return ul;
}

// ── 마크다운: 블록과 인라인을 나눠 textContent 로만 그린다 ─────────────────────
function inline(text) {
  const out = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|_[^_\s][^_]*_)/g;
  let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const s = m[0];
    if (s.startsWith("**")) out.push($("strong", {}, s.slice(2, -2)));
    else if (s.startsWith("`")) out.push($("code", {}, s.slice(1, -1)));
    else out.push($("em", {}, s.slice(1, -1)));
    last = m.index + s.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}
function markdown(text) {
  const root = $("div", { class: "md" });
  const lines = String(text || "").split("\n");
  let para = [], list = null, fence = null;
  const flush = () => { if (para.length) root.append($("p", {}, inline(para.join(" ")))); para = []; };
  const cells = (l) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith("```")) { flush(); list = null; if (fence) { root.append($("pre", {}, fence.join("\n"))); fence = null; } else fence = []; continue; }
    if (fence) { fence.push(line); continue; }
    const h = /^(#{1,4})\s+(.*)$/.exec(line);
    if (h) { flush(); list = null; root.append($("h" + h[1].length, {}, inline(h[2]))); continue; }
    if (/^\s*\|.*\|\s*$/.test(line) && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1] || "")) {
      flush(); list = null;
      const head = cells(line); i += 2;
      const rows = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) rows.push(cells(lines[i++]));
      i--;
      root.append($("table", {}, $("thead", {}, $("tr", {}, head.map((c) => $("th", {}, inline(c))))), $("tbody", {}, stagger(rows.map((r) => $("tr", {}, r.map((c) => $("td", {}, inline(c)))))))));
      continue;
    }
    if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) { flush(); list = null; root.append($("hr")); continue; }
    const q = /^>\s?(.*)$/.exec(line);
    if (q) { flush(); list = null; root.append($("blockquote", {}, inline(q[1]))); continue; }
    const li = /^\s*(?:[-*•]|\d{1,2}[.)])\s+(.*)$/.exec(line);
    if (li) { flush(); if (!list) { list = $("ul"); root.append(list); } list.append($("li", {}, inline(li[1]))); continue; }
    if (!line.trim()) { flush(); list = null; continue; }
    list = null;
    para.push(line);
  }
  flush();
  return root;
}

function openSheet(title, body) {
  const sheet = $("div", { class: "sheet", role: "dialog", "aria-modal": "true", "aria-label": title });
  const close = () => { sheet.remove(); document.removeEventListener("keydown", esc); };
  const esc = (e) => { if (e.key === "Escape") close(); };
  sheet.addEventListener("click", (e) => { if (e.target === sheet) close(); });
  document.addEventListener("keydown", esc);
  sheet.append($("div", { class: "body" }, $("div", { class: "row", style: "justify-content:space-between" }, $("strong", { style: "color:var(--white)" }, title), $("button", { class: "btn", onclick: close }, "닫기 (Esc)")), body));
  document.body.append(sheet);
}
async function openReport(id) {
  try {
    const doc = await api("/api/report?id=" + encodeURIComponent(id));
    openSheet(doc.title || id, markdown(doc.text));
  } catch (e) { toast("리포트를 열 수 없습니다: " + e.message); }
}

// ── 주간 · 월간 ─────────────────────────────────────────────────────────────
const periodCache = {};
async function periodPanel(kind) {
  const data = periodCache[kind] || (periodCache[kind] = await api("/api/periods?kind=" + kind));
  const list = data.periods;
  if (!list.length) return [$("div", { class: "notice" }, "아직 집계할 기간이 없습니다.")];
  const host = $("div");
  let idx = 0;
  const weight = (p) => p.todos.opened + p.todos.closed + p.totals.report_days + Math.sqrt(p.totals.messages || 0);
  const peak = Math.max(1, ...list.map(weight));

  const render = (dir) => {
    const p = list[idx];
    const strip = $("div", { class: "strip", role: "group", "aria-label": kind === "week" ? "주 선택" : "달 선택" },
      stagger(list.slice().reverse().map((q) => {
        const i = list.indexOf(q);
        return $("button", { title: q.label + " · 신규 " + q.todos.opened + " · 종결 " + q.todos.closed, "aria-label": q.label, "aria-current": String(i === idx), style: "height:" + Math.max(12, Math.round((weight(q) / peak) * 100)) + "%", onclick: () => { const d = i < idx ? "l" : "r"; idx = i; render(d); } });
      })));
    const stepper = $("div", { class: "stepper reveal" },
      $("button", { class: "btn", disabled: idx >= list.length - 1, onclick: () => { idx++; render("r"); }, "aria-label": "이전" }, "◀"),
      $("div", { class: "label" }, p.label, $("small", {}, p.current ? "진행 중 · " + p.elapsed_days + "/" + p.total_days + "일째" : p.start + " ~ " + p.end)),
      $("button", { class: "btn", disabled: idx === 0, onclick: () => { idx--; render("l"); }, "aria-label": "다음" }, "▶"),
      strip,
      p.report && ME.role === "admin" ? $("button", { class: "btn primary", onclick: () => openReport(p.report) }, kind === "week" ? "주간 리포트" : "월간 리포트") : null);

    const body = $("div", { class: dir === "l" ? "slide-l" : dir === "r" ? "slide-r" : "" }, periodBody(p, kind));
    host.replaceChildren(stepper, body);
    reveal(host);
  };
  render();
  return [host];
}

function kpi(label, value, cls = "", extra = null) {
  const b = $("b");
  const el = card({ class: "card kpi reveal " + cls }, b, $("span", {}, label), extra);
  countUp(b, value);
  return el;
}

function periodBody(p, kind) {
  const t = p.todos;
  const nodes = [];
  nodes.push($("div", { class: "kpis" },
    kpi("신규 To-do", t.opened, "", null),
    kpi("종결 · 결정", t.closed, "ok"),
    kpi("기말 열림", t.open_end),
    kpi("이월 (기간 전부터)", t.carried, "warn"),
    kpi("마감 지남", t.overdue, t.overdue ? "bad" : ""),
    kpi("일일보고 (사람·일)", p.totals.report_days, "", $("div", { class: "spark" }, ring(p.current ? p.elapsed_days / p.total_days : 1, { label: "기간 경과" })))));

  // To-do 흐름: 이월 | 신규 | 종결
  const flowTotal = Math.max(1, t.carried + t.opened + t.closed);
  const seg = (cls, n, label) => { const d = $("div", { class: cls, title: label + " " + n }, n ? label + " " + n : ""); requestAnimationFrame(() => requestAnimationFrame(() => { d.style.width = (n / flowTotal) * 100 + "%"; })); return d; };
  nodes.push($("h2", { class: "reveal" }, "To-do 흐름", $("span", { class: "count" }, "열린 일이 어디서 와서 어디로 갔나")),
    card({}, $("div", { class: "flow" }, seg("carried", t.carried, "이월"), seg("opened", t.opened, "신규"), seg("closed", t.closed, "종결")),
      $("div", { class: "legend" },
        $("span", {}, $("i", { style: "background:var(--accent)" }), "이월 — 기간 전에 열려 아직 열린 일"),
        $("span", {}, $("i", { style: "background:var(--info)" }), "신규 — 이 기간에 열림"),
        $("span", {}, $("i", { style: "background:var(--ok)" }), "종결 — 이 기간에 닫혀 결정 기록으로")),
      t.unknown_closed ? $("p", { class: "muted", style: "font-size:12px;margin-top:8px" }, "종결일이 기록되지 않은 항목 " + t.unknown_closed + "건은 어느 기간에도 넣지 않았습니다(날짜를 짐작하지 않음).") : null));

  // 활동
  nodes.push($("h2", { class: "reveal" }, kind === "week" ? "이번 주 리듬" : "이달의 형태", $("span", { class: "count" }, "사람 발화 " + p.totals.messages + " · 활동 " + p.totals.active_people + "명 · 보고자 " + p.totals.reporters + "명")),
    card({}, kind === "week" ? weekBars(p.activity) : monthHeat(p.activity)));

  // 사람별 진행 — 실제 진행 위주
  nodes.push($("h2", { class: "reveal" }, "사람별 진행", $("span", { class: "count" }, "일일보고 기준 · 진행·다음·막힘은 기간 안 가장 최근 보고")));
  nodes.push(p.progress.length ? $("div", { class: "people" }, p.progress.map((x) => personCard(x, p))) : card({}, $("p", { class: "empty" }, "이 기간에 일일보고가 없습니다.")));

  // 열린 To-do
  nodes.push($("h2", { class: "reveal" }, p.current ? "지금 열린 To-do" : "기말에 열려 있던 To-do", $("span", { class: "count" }, t.open_end + "건 · 마감 지남·오래된 순")));
  nodes.push(t.open_items.length ? todoRows(t.open_items.map((i) => ({ ...i, who: i.owner })), 10) : card({}, $("p", { class: "empty" }, "열린 To-do 가 없습니다.")));

  // 이 기간의 결정
  nodes.push($("h2", { class: "reveal" }, "이 기간의 결정", $("span", { class: "count" }, p.decisions.length + "건 · 종결되어 진행판에서 빠진 일")));
  nodes.push(p.decisions.length ? timeline(p.decisions) : card({}, $("p", { class: "empty" }, "이 기간에 종결된 항목이 없습니다.")));

  // 캠페인
  const camp = [...p.campaigns.launched.map((n) => tag("런칭 · " + n, "ok")), ...p.campaigns.ended.map((n) => tag("종료 · " + n, ""))];
  if (camp.length) nodes.push($("h2", { class: "reveal" }, "캠페인 전이"), card({}, stagger(camp)));
  return nodes;
}

function weekBars(activity) {
  const peak = Math.max(1, ...activity.map((a) => a.messages || 0));
  return $("div", { class: "bars" }, stagger(activity.map((a) => {
    const future = a.messages === null;
    const h = future ? 100 : Math.max(4, Math.round(((a.messages || 0) / peak) * 100));
    return $("div", { class: "col" },
      $("span", { class: "n" }, future ? "" : a.messages),
      $("div", { class: "bar " + (future ? "future" : a.messages ? "" : "none"), style: "height:" + h + "%", title: a.date + (future ? " · 미도래" : " · 발화 " + a.messages + " · 보고자 " + a.reporters) }),
      $("div", { class: "dots", title: "일일보고 " + (a.reporters || 0) + "명" }, stagger(Array.from({ length: Math.min(8, a.reporters || 0) }, () => $("i")))),
      $("span", { class: "d" }, a.weekday + " " + a.date.slice(5)));
  })));
}

function monthHeat(activity) {
  const peak = Math.max(1, ...activity.map((a) => a.messages || 0));
  const first = new Date(activity[0].date + "T00:00:00");
  const pad = (first.getDay() + 6) % 7; // 월요일 시작
  const cells = [..."월화수목금토일"].map((d) => $("div", { class: "wd" }, d));
  for (let i = 0; i < pad; i++) cells.push($("div", { class: "c blank" }));
  activity.forEach((a, i) => {
    const future = a.messages === null;
    const k = future ? 0 : (a.messages || 0) / peak;
    const bg = future ? "" : "background:rgba(232,163,61," + (0.08 + k * 0.82).toFixed(2) + ")";
    const c = $("div", { class: "c" + (future ? " future" : ""), style: bg + ";--i:" + i, title: a.date + (future ? " · 미도래" : " · 발화 " + a.messages + " · 보고자 " + a.reporters) },
      $("span", {}, a.date.slice(8)), $("b", {}, future ? "" : a.messages));
    cells.push(c);
  });
  return $("div", { class: "heat" }, cells);
}

function personCard(x, p) {
  const workdays = p.current ? Math.max(1, Math.min(5, p.elapsed_days)) : (p.kind === "week" ? 5 : Math.round(p.total_days * 5 / 7));
  return card({ class: "card person reveal" },
    $("div", { class: "top" }, $("div", { class: "avatar" }, initials(x.name)),
      $("div", {}, $("div", { class: "name" }, x.name), $("div", { class: "sub" }, "보고 " + x.report_days + "일 · 마지막 " + x.last_report)),
      ring(x.report_days / workdays, { size: 46, color: x.blocked.length ? "var(--bad)" : "var(--ok)", label: "보고 " + x.report_days + "/" + workdays })),
    x.blocked.length ? [$("h3", { style: "color:var(--bad)" }, "막힘 · 이슈"), itemList(x.blocked, "blocked")] : null,
    x.support.length ? [$("h3", {}, "지원 요청"), itemList(x.support, "support")] : null,
    x.doing.length ? [$("h3", {}, "진행 중"), itemList(x.doing, "doing")] : null,
    x.high.length ? [$("h3", { style: "color:var(--violet)" }, "우선순위 High"), itemList(x.high, "high")] : null,
    x.next.length ? [$("h3", { style: "color:var(--info)" }, "다음 할 일"), itemList(x.next, "next", 4)] : null,
    x.done.length ? [$("h3", { style: "color:var(--ok)" }, "한 일"), itemList(x.done, "done", 4)] : null);
}

function todoRows(items, limit = 12) {
  const host = $("div");
  const paint = (n) => fill(host, stagger(items.slice(0, n).map((i) => {
    const bar = $("i");
    requestAnimationFrame(() => requestAnimationFrame(() => { bar.style.width = Math.min(100, ((i.age_days || 0) / 60) * 100) + "%"; bar.style.backgroundPosition = Math.min(100, (i.age_days || 0) * 2) + "% 0"; }));
    return $("div", { class: "todo reveal" },
      $("div", { class: "id" }, i.id),
      $("div", {}, $("div", { class: "t" }, i.title), $("div", { class: "meta" }, [i.who ? "담당 " + i.who : "담당 미기록", i.room ? "방 " + i.room : null, i.due ? "마감 " + i.due : null].filter(Boolean).join(" · ")), $("div", { class: "age", title: "경과 " + days(i.age_days) }, bar)),
      $("div", { style: "text-align:right" }, statusTag(i.status), i.overdue_days ? tag("마감 " + i.overdue_days + "일 지남", "bad pulse") : null, i.stale ? tag("7일+ 방치", "warn") : null, $("div", { class: "meta" }, days(i.age_days))));
  })), items.length > n ? $("button", { class: "btn", onclick: () => paint(items.length) }, (items.length - n) + "건 더 보기") : null);
  paint(limit);
  reveal(host);
  return host;
}

function timeline(decisions) {
  const host = $("div", { class: "timeline" });
  let month = null;
  decisions.forEach((d, i) => {
    const m = d.closed_at ? d.closed_at.slice(0, 7) : "종결일 미기록";
    if (m !== month) { month = m; host.append($("div", { class: "month-head" }, m)); }
    const wrong = /정정|대체/.test(d.outcome || "");
    host.append($("div", { class: "tl card reveal" + (wrong ? " wrong" : ""), style: "--i:" + (i % 14) },
      $("div", { class: "when" }, (d.closed_at || "날짜 미기록") + " · " + d.id),
      $("div", { style: "color:var(--white)" }, d.title),
      $("div", {}, tag(d.outcome || "종결", wrong ? "" : "ok"), d.room ? tag(d.room) : null),
      d.resolution ? $("p", { class: "muted" }, "결정: " + d.resolution) : null));
  });
  return host;
}

// ── To-do (지금) ────────────────────────────────────────────────────────────
function todoPanel(team) {
  const names = Object.fromEntries(team.members.map((m) => [m.key, m.name]));
  const items = team.open.map((i) => ({ ...i, who: names[i.assignee] || null }));
  const filters = {
    all: ["전체", () => true],
    overdue: ["마감 지남", (i) => i.overdue_days],
    review: ["결정 대기", (i) => i.status === "review"],
    blocked: ["막힘", (i) => i.status === "blocked"],
    stale: ["7일+ 방치", (i) => i.stale],
  };
  let current = "all", q = "";
  const body = $("div");
  const chips = $("div", { class: "chips" });
  const search = $("input", { type: "search", placeholder: "제목·담당·방 검색", "aria-label": "To-do 검색", oninput: (e) => { q = e.target.value.trim().toLowerCase(); paint(); } });
  const paint = () => {
    chips.replaceChildren(...Object.entries(filters).map(([k, [label, fn]]) => $("button", { class: "chip", "aria-pressed": String(k === current), onclick: () => { current = k; paint(); } }, label + " " + items.filter(fn).length)));
    const shown = items.filter(filters[current][1]).filter((i) => !q || [i.title, i.who, i.room, i.id].join(" ").toLowerCase().includes(q))
      .sort((a, b) => (b.overdue_days || 0) - (a.overdue_days || 0) || (b.age_days ?? -1) - (a.age_days ?? -1));
    const lanes = [["review", "결정 대기"], ["blocked", "막힘"], ["todo", "할 일"]];
    body.replaceChildren(shown.length ? $("div", { class: "kanban" }, lanes.map(([s, label]) => {
      const lane = shown.filter((i) => i.status === s);
      return $("div", { class: "lane" }, $("h3", {}, $("span", {}, label), $("span", { class: "muted" }, lane.length)), lane.length ? todoRows(lane, 8) : $("p", { class: "empty" }, "없음"));
    })) : $("p", { class: "empty" }, "조건에 맞는 To-do 가 없습니다."));
    reveal(body);
  };
  paint();
  return [
    $("div", { class: "kpis" },
      kpi("열린 To-do", team.counts.todos_open), kpi("결정 대기", team.decisions.length, "warn"), kpi("마감 지남", team.counts.todos_overdue ?? team.overdue.length, "bad"),
      kpi("7일+ 방치", team.counts.todos_stale, "warn"), kpi("결정 기록", team.counts.decisions ?? team.decision_log.length, "ok")),
    $("h2", { class: "reveal" }, "지금 열린 일", $("span", { class: "count" }, "종결된 항목은 '결정 기록'으로 옮겨졌습니다")),
    $("div", { class: "row" }, chips, search),
    body,
    $("p", { class: "muted", style: "margin-top:16px" }, "기준 " + team.generated_at + " · Lark 브리핑 데이터 (반출 게이트 통과)"),
  ];
}

// ── 결정 기록 ───────────────────────────────────────────────────────────────
function decisionPanel(team) {
  const log = team.decision_log || [];
  const body = $("div");
  const search = $("input", { type: "search", placeholder: "결정 검색", "aria-label": "결정 검색", oninput: (e) => paint(e.target.value.trim().toLowerCase()) });
  const paint = (q = "") => {
    const shown = log.filter((d) => !q || [d.id, d.title, d.resolution, d.room].join(" ").toLowerCase().includes(q));
    body.replaceChildren(shown.length ? timeline(shown) : $("p", { class: "empty" }, "결정 기록이 없습니다."));
    reveal(body);
  };
  paint();
  return [
    $("div", { class: "kpis" }, kpi("결정·완료", log.filter((d) => !/정정|대체/.test(d.outcome)).length, "ok"), kpi("판정 정정·대체", log.filter((d) => /정정|대체/.test(d.outcome)).length), kpi("종결일 미기록", log.filter((d) => !d.closed_at).length)),
    $("h2", { class: "reveal" }, "결정 기록", $("span", { class: "count" }, "마감된 To-do 는 지우지 않고 여기 남는다 — 무엇을 정했고 언제 닫았나")),
    $("div", { class: "row" }, search),
    body,
  ];
}

// ── 내 일 · 사람별 ───────────────────────────────────────────────────────────
function personPanel(p) {
  const open = p.todos.filter((t) => ["todo", "review", "blocked"].includes(t.status));
  const closed = p.todos.filter((t) => !["todo", "review", "blocked"].includes(t.status));
  const latest = p.daily_reports[0];
  const months = Object.entries(p.stats.by_month || {}).sort();
  const peak = Math.max(1, ...months.map(([, n]) => n));
  const nodes = [
    $("h2", { class: "reveal" }, $("span", { class: "avatar", style: "width:34px;height:34px" }, initials(p.name)), p.name, p.in_roster ? null : tag("Lark 명단 밖", "warn")),
    $("div", { class: "kpis" }, kpi("열린 To-do", open.length), kpi("마감 지남", open.filter((t) => t.overdue_days).length, "bad"), kpi("일일보고", p.daily_reports.length), kpi("Lark 발화", p.stats.messages), kpi("결정 기록", closed.length, "ok")),
  ];
  if (months.length) nodes.push(card({}, $("h3", {}, "월별 발화"), $("div", { class: "bars", style: "height:110px" }, stagger(months.map(([m, n]) => $("div", { class: "col" }, $("span", { class: "n" }, n), $("div", { class: "bar", style: "height:" + Math.max(4, Math.round((n / peak) * 100)) + "%" }), $("span", { class: "d" }, m.slice(2))))))));
  if (latest) {
    nodes.push($("h2", { class: "reveal" }, "최근 일일보고", $("span", { class: "count" }, latest.date + " · " + latest.room)),
      $("div", { class: "people" }, personCard({ name: p.name, report_days: 1, last_report: latest.date, done: latest.today, doing: latest.doing, next: latest.next, blocked: latest.blocked, support: latest.support, high: (latest.actions || {}).high || [] }, { current: false, kind: "week", total_days: 7, elapsed_days: 7 })));
  } else nodes.push($("p", { class: "empty" }, "일일보고 기록이 없습니다 ([일일보고] 머리가 있는 글만 셉니다)."));
  nodes.push($("h2", { class: "reveal" }, "내 To-do", $("span", { class: "count" }, open.length + "건")), open.length ? todoRows(open.map((t) => ({ ...t, who: p.name }))) : card({}, $("p", { class: "empty" }, "담당으로 기록된 열린 항목이 없습니다.")));
  if (closed.length) nodes.push($("h2", { class: "reveal" }, "내 결정 기록"), timeline(closed.map((t) => ({ id: t.id, title: t.title, outcome: t.outcome || (t.status === "archived" ? "판정 정정·대체" : "결정·완료"), closed_at: t.closed_at, resolution: t.resolution, room: t.room }))));
  if (p.campaigns.length) nodes.push($("h2", { class: "reveal" }, "맡은 캠페인"), card({}, stagger(p.campaigns.map((c) => tag(c, "info")))));
  if (p.local_layers && Object.keys(p.local_layers).length) nodes.push($("h2", { class: "reveal" }, "분석 층 ", tag("관리자 전용", "warn"), tag("추론·미검증", "bad")), card({}, $("pre", { style: "white-space:pre-wrap;margin:0" }, JSON.stringify(p.local_layers, null, 2))));
  nodes.push($("h2", { class: "reveal" }, "내가 쓴 글"), messageList(p.messages, { person: p.name }));
  return nodes;
}

function messageList(messages, { person = null, room = null } = {}) {
  const input = $("input", { type: "search", placeholder: "검색 (Enter)", "aria-label": "메시지 검색" });
  const rows = $("div");
  const render = (ms) => rows.replaceChildren(...(ms.length ? ms.map((m) => $("div", { class: "msg" }, $("div", { class: "meta" }, (m.ts || m.date || "").replace("T", " ") + " · " + m.room + (person ? "" : " · " + m.author) + (m.live ? " · 실시간" : "")), $("div", { class: "text" }, m.text))) : [$("p", { class: "empty" }, "메시지가 없습니다")]));
  input.addEventListener("keydown", async (e) => {
    if (e.key !== "Enter") return;
    const qs = new URLSearchParams({ q: input.value });
    if (person) qs.set("person", person);
    if (room) qs.set("room", room);
    try { render((await api("/api/search?" + qs)).messages); } catch (err) { toast(err.message); }
  });
  render(messages);
  return card({}, $("div", { class: "row" }, input, $("span", { class: "muted" }, "최근 " + messages.length + "건")), rows);
}

function peoplePanel(p) {
  return [card({}, $("table", { class: "plain" },
    $("tr", {}, ["사람", "마지막 발화", "발화", "일일보고", "최근 보고", "막힘", "열린 To-do"].map((h) => $("th", {}, h))),
    stagger(p.people.map((r) => $("tr", { class: "click reveal", onclick: () => openPerson(r.name) },
      $("td", {}, r.name, r.in_roster ? null : " ", r.in_roster ? null : tag("명단 밖", "warn")),
      $("td", {}, r.last || "—"), $("td", {}, r.messages), $("td", {}, r.reports), $("td", {}, r.latest_report ? r.latest_report.date : "—"),
      $("td", {}, r.latest_report && r.latest_report.blocked && r.latest_report.blocked.length ? tag(r.latest_report.blocked.length + "건", "bad") : "—"), $("td", {}, r.open_todos))))))];
}

async function openPerson(name) {
  select("people", false);
  loading();
  try { show($("button", { class: "btn", onclick: () => select("people") }, "← 사람 목록"), personPanel(await api("/api/person?name=" + encodeURIComponent(name)))); }
  catch (e) { show($("div", { class: "notice" }, e.message)); }
}

function roomsPanel(rooms) {
  const side = $("div", { class: "list card" });
  const body = $("div", {}, $("p", { class: "empty" }, "왼쪽에서 방을 고르세요."));
  rooms.forEach((r) => {
    const b = $("button", {}, r.name, $("div", { class: "muted" }, r.count + "건 · 마지막 " + r.last));
    b.addEventListener("click", async () => {
      side.querySelectorAll("button").forEach((x) => x.removeAttribute("aria-current"));
      b.setAttribute("aria-current", "true");
      const data = await api("/api/room?name=" + encodeURIComponent(r.name));
      body.replaceChildren($("h2", {}, r.name, $("span", { class: "count" }, r.count + "건 · " + r.first + " ~ " + r.last)), messageList(data.messages, { room: r.name }));
      reveal(body);
    });
    side.append(b);
  });
  return [$("div", { class: "split" }, side, body)];
}

function reportsPanel(reports) {
  const kinds = { weekly: "주간", monthly: "월간", brief: "브리핑", daily: "일간", analysis: "종합 분석" };
  const filter = $("select", { "aria-label": "종류" }, $("option", { value: "" }, "전체"), Object.entries(kinds).map(([k, v]) => $("option", { value: k }, v)));
  const side = $("div", { class: "list card" });
  const body = $("div", {}, $("p", { class: "empty" }, "왼쪽에서 리포트를 고르세요."));
  const fill = () => {
    side.replaceChildren(...reports.filter((r) => !filter.value || r.kind === filter.value).map((r) => {
      const b = $("button", {}, r.title, $("div", { class: "muted" }, kinds[r.kind] + (r.date ? " · " + r.date : "")));
      b.addEventListener("click", async () => {
        side.querySelectorAll("button").forEach((x) => x.removeAttribute("aria-current"));
        b.setAttribute("aria-current", "true");
        try { const doc = await api("/api/report?id=" + encodeURIComponent(r.id)); body.replaceChildren(card({}, markdown(doc.text))); reveal(body); }
        catch (e) { toast(e.message); }
      });
      return b;
    }));
  };
  filter.addEventListener("change", fill);
  filter.value = "weekly";
  fill();
  return [$("div", { class: "row" }, filter, $("span", { class: "muted" }, reports.length + "건")), $("div", { class: "split" }, side, body)];
}

// ── 탭 ──────────────────────────────────────────────────────────────────────
const TABS = {
  week: { label: "주간", load: () => periodPanel("week") },
  month: { label: "월간", load: () => periodPanel("month") },
  todo: { label: "To-do", load: async () => todoPanel(await api("/api/team")) },
  decisions: { label: "결정 기록", load: async () => decisionPanel(await api("/api/team")) },
  me: { label: "내 일", load: async () => personPanel(await api("/api/person?name=" + encodeURIComponent(ME.person))) },
  people: { label: "사람별", admin: true, load: async () => peoplePanel(await api("/api/problems")) },
  rooms: { label: "방 원문", admin: true, load: async () => roomsPanel((await api("/api/rooms")).rooms) },
  reports: { label: "리포트", admin: true, load: async () => reportsPanel((await api("/api/reports")).reports) },
  brief: { label: "브리핑 대시보드", load: async () => [$("p", { class: "muted" }, ME.role === "admin" ? "예약 루틴이 매일 07:00 에 만드는 6탭 대시보드(전체판)" : "예약 루틴 대시보드(공유판)"), $("iframe", { src: "/view/dashboard?kind=" + (ME.role === "admin" ? "full" : "share"), title: "브리핑 대시보드" })] },
};

let ME = null;
function moveInk() {
  const on = document.querySelector("#tabs button[aria-selected=true]");
  const ink = document.querySelector("#tabs .ink");
  if (!on || !ink) return;
  ink.style.left = on.offsetLeft + 10 + "px";
  ink.style.width = on.offsetWidth - 20 + "px";
}
function select(key, load = true) {
  document.querySelectorAll("#tabs button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.key === key)));
  moveInk();
  try { history.replaceState(null, "", "#" + key); } catch (e) { /* file:// 등 */ }
  if (!load) return;
  loading();
  Promise.resolve(TABS[key].load()).then((nodes) => show(nodes)).catch((e) => show($("div", { class: "notice" }, e.message)));
}

(async () => {
  try { ME = await api("/api/me"); } catch (e) { return show($("div", { class: "notice" }, "대시보드에 닿지 못했습니다: " + e.message)); }
  if (!ME.signed_in) return show($("div", { class: "notice" }, "사무실에 먼저 로그인하세요. ", $("a", { href: ME.login_url }, "사무실 로그인")));
  if (!ME.linked) return show($("div", { class: "notice" }, ME.nickname + " 계정이 아직 Lark 사람과 연결되지 않았습니다. 관리자(Dylan)에게 연결을 요청하세요."));
  document.getElementById("who").textContent = ME.nickname + " · " + ME.person + (ME.role === "admin" ? " · 관리자" : "");
  document.getElementById("stamp").textContent = ME.generated_at ? "기준 " + ME.generated_at.replace("T", " ").slice(0, 16) : "";
  const tabs = document.getElementById("tabs");
  for (const [key, t] of Object.entries(TABS)) {
    if (t.admin && ME.role !== "admin") continue;
    tabs.append($("button", { role: "tab", "data-key": key, "aria-selected": "false", onclick: () => select(key) }, t.label));
  }
  tabs.append($("span", { class: "ink", "aria-hidden": "true" }));
  addEventListener("resize", moveInk);
  // 주소의 #탭 이 바뀌면(뒤로 가기·북마크·링크) 그 탭으로 — 처음 한 번만 읽으면 이동이 안 먹는다
  addEventListener("hashchange", () => {
    const k = location.hash.slice(1);
    const on = document.querySelector("#tabs button[aria-selected=true]");
    if (TABS[k] && !(TABS[k].admin && ME.role !== "admin") && (!on || on.dataset.key !== k)) select(k);
  });
  const start = location.hash.slice(1);
  select(TABS[start] && !(TABS[start].admin && ME.role !== "admin") ? start : "week");
})();
