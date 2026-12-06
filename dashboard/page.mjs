// 대시보드 화면 — 한 페이지, 외부 리소스 0. 스타일(style.css)과 화면 코드(client.js)는 따로 쓰고 여기서 그대로 싣는다:
// 템플릿 문자열 안에 화면 코드를 쓰면 정규식·따옴표 이스케이프가 조용히 깨진다(옛 page.mjs 의 함정).
// 원문(Lark 메시지·리포트)은 client.js 가 전부 textContent 로만 그린다.

import { readFileSync } from "node:fs";

const CSS = readFileSync(new URL("./style.css", import.meta.url), "utf8");
const JS = readFileSync(new URL("./client.js", import.meta.url), "utf8");
if (/<\/(script|style)/i.test(CSS + JS)) throw new Error("style.css/client.js 에 </script>·</style> 가 있으면 페이지가 깨진다");

export function renderDashboardPage() {
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<title>Famigo Office 대시보드</title>
<style>
${CSS}
</style>
</head>
<body>
<header>
  <div class="brand"><i aria-hidden="true"></i>Famigo Office</div>
  <span class="live"><b aria-hidden="true"></b><span id="stamp"></span></span>
  <span class="who" id="who"></span>
</header>
<nav id="tabs" role="tablist" aria-label="대시보드"></nav>
<main id="view" aria-live="polite"></main>
<div class="toast" id="toast" role="status"></div>
<script>
${JS}
</script>
</body>
</html>`;
}
