import type { NotesDocument } from "@meeting-notes/shared";

export type MeetingMarkdownSection = "all" | "agenda" | "followups" | "transcript-summary";
export interface MeetingExport { content: string; filename: string; contentType: string }
const titles = { all: "회의요약", agenda: "안건", followups: "FU", "transcript-summary": "전사요약" };
const priority = { high: "높음", medium: "보통", low: "낮음" };
const text = (value: unknown) => String(value ?? "");
const html = (value: unknown) => text(value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const md = (value: unknown) => text(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
  .replace(/[\\`*_{}\[\]()#+.!|~\-]/g, "\\$&").replace(/\r\n?/g, "\n");
const heading = (value: unknown) => md(text(value).replace(/\s+/g, " ").trim());
const lines = (items: readonly string[]) => items.length ? items.map((v) => `- ${md(v).replace(/\n/g, "\n  ")}`).join("\n") : "기록된 내용이 없습니다.";
function filename(title: string, suffix: string, extension: string) {
  const encoder = new TextEncoder();
  let safe = "";
  for (const character of title.replace(/[<>:"/\\|?*\u0000-\u001f\u007f]/g, "_").trim()) {
    if (encoder.encode(safe + character).length > 180) break;
    safe += character;
  }
  safe = safe.replace(/[. ]+$/, "") || "회의";
  return `${safe}_${suffix}.${extension}`;
}
function time(seconds: number) {
  const s = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  return `${Math.floor(s / 3600) ? `${Math.floor(s / 3600)}:` : ""}${String(Math.floor(s / 60) % 60).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}
function speaker(doc: NotesDocument, id?: string, fallback?: string) {
  const person = doc.speakers.find((s) => s.id === id);
  return `${person?.label || fallback || id || "미정"}${person?.reviewRequired && !person.nameConfirmedByUser ? " (이름 검토 필요)" : ""}`;
}
function metadata(doc: NotesDocument) {
  return [`생성: ${doc.generatedAt || "미기록"}`, `길이: ${time(doc.durationSec)}`, `회의 유형: ${doc.meetingType || "미기록"}`];
}
function agendaMarkdown(doc: NotesDocument) {
  return ["## 안건", "", ...(doc.agenda.length ? doc.agenda.flatMap((a, i) => [
    `### ${i + 1}. ${heading(a.title)}`, "", `${time(a.startSec)}–${time(a.endSec)}`, "",
    md(a.background), "", "#### 논의", lines(a.discussionPoints), "", "#### 결정 사항", lines(a.decisions), "",
    "#### 미결 사항", lines(a.openQuestions), "", `참여자: ${md(a.participants.map((id) => speaker(doc, id)).join(", ") || "미기록")}`, "",
  ]) : ["기록된 안건이 없습니다.", ""])];
}
function followUpsMarkdown(doc: NotesDocument) {
  return ["## F/U · 후속 조치", "", ...(doc.followUps.length ? doc.followUps.flatMap((f) => [
    `- [ ] ${md(f.title).replace(/\n/g, "\n  ")}`,
    `  - 담당: ${md(speaker(doc, f.ownerSpeakerId, f.ownerName))}`,
    `  - 기한: ${md(f.dueHint || "미정")}`,
    `  - 우선순위: ${priority[f.priority] || "미정"}`,
    `  - 구분: ${f.status === "carried_over" ? `이월${f.carriedFrom ? ` (${md(f.carriedFrom)})` : ""}` : "신규"}`,
    ...(f.evidenceSegmentIds?.length ? [`  - 근거 발언: ${md(f.evidenceSegmentIds.join(", "))}`] : []), "",
  ]) : ["기록된 후속 조치가 없습니다.", ""])];
}
function transcriptMarkdown(doc: NotesDocument) {
  const analysis = doc.transcriptAnalysis;
  return ["## 전사 요약", "", "전사에서 추출한 토픽별 요약입니다. 발언 전문은 포함하지 않습니다.", "",
    "### 전체 개요", md(doc.summary.overview), "", `주요 언어: ${md(analysis?.primaryLanguage || doc.detectedLanguage || "미확인")}`, "",
    ...(doc.topics.length ? doc.topics.flatMap((t, i) => [
      `### ${i + 1}. ${heading(t.title)}`, "", `${time(t.startSec)}–${time(t.endSec)}`, "", md(t.summary), "",
      ...(t.keywords?.length ? [`키워드: ${md(t.keywords.join(", "))}`, ""] : []),
    ]) : ["기록된 토픽별 요약이 없습니다.", ""]),
    ...(analysis?.quality?.issues?.length ? ["### 전사 검토 사항", lines(analysis.quality.issues.map((i) => i.description)), ""] : []),
    ...(analysis?.glossary?.length ? ["### 용어", lines(analysis.glossary.map((g) => `${g.term}${g.normalized ? ` → ${g.normalized}` : ""}${g.notes ? `: ${g.notes}` : ""}`)), ""] : []),
  ];
}

export function meetingMarkdown(doc: NotesDocument, section: MeetingMarkdownSection = "all"): MeetingExport {
  const out = [`# ${heading(doc.title)} — ${titles[section]}`, "", ...metadata(doc).map((v) => md(v)), ""];
  if (section === "all") {
    out.push("## 회의 요약", "", md(doc.summary.headline), "", md(doc.summary.overview), "",
      "### 참석자", lines(doc.speakers.map((s) => `${speaker(doc, s.id)}${s.role ? ` · ${s.role}` : ""}`)), "",
      "### 결정 사항", lines(doc.summary.keyDecisions), "", "### 핵심 논의",
      lines(doc.summary.keyDiscussions.map((d) => `${d.title}: ${d.detail}`)), "", "### 리스크와 이슈", lines(doc.summary.risksAndIssues), "",
      "### 다음 단계", lines(doc.summary.nextSteps), "");
    if (doc.brief) out.push("### 핵심 결론과 결정 과정", md(doc.brief.headline), "", ...doc.brief.decisions.flatMap((d) => [
      `- ${md(d.decision).replace(/\n/g, "\n  ")}`,
      `  ${md(d.rationaleStatus === "supported" && d.process ? d.process : "결정 근거 미확인").replace(/\n/g, "\n  ")}`, "",
    ]));
  }
  if (section === "all" || section === "agenda") out.push(...agendaMarkdown(doc));
  if (section === "all" || section === "followups") out.push(...followUpsMarkdown(doc));
  if (section === "all" || section === "transcript-summary") out.push(...transcriptMarkdown(doc));
  return { content: out.join("\n").trimEnd() + "\n", filename: filename(doc.title, titles[section], "md"), contentType: "text/markdown;charset=utf-8" };
}

const stylesheet = `
:root{color-scheme:light;--ink:#18243b;--muted:#58677b;--line:#dce3ec;--accent:#2356ac;--paper:#fff;--bg:#f3f5f9}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.7 system-ui,-apple-system,"Noto Sans KR",sans-serif;overflow-wrap:anywhere}
a{color:var(--accent)}button,input{font:inherit}button{cursor:pointer;background:var(--paper);color:var(--ink);border:1px solid var(--line);border-radius:9px;padding:8px 13px}button:hover{border-color:var(--accent)}button:focus-visible,input:focus-visible,a:focus-visible{outline:3px solid #81a9ef;outline-offset:3px}
.layout{display:grid;grid-template-columns:225px minmax(0,920px);gap:40px;max-width:1240px;margin:auto;padding:32px 24px}aside{position:sticky;top:24px;align-self:start}nav{display:grid;gap:8px;margin-top:24px}nav a{text-decoration:none;padding:8px 12px;border-radius:8px}nav a:hover{background:#e5ecf9}.brand{font-size:12px;letter-spacing:.16em;font-weight:800;color:var(--accent)}
h1{font-size:clamp(28px,4vw,44px);line-height:1.3;letter-spacing:-.04em;margin:14px 0}h2{font-size:24px;margin:0 0 20px}h3{font-size:17px;margin:20px 0 8px}p{margin:8px 0;white-space:pre-wrap}.muted,.meta{color:var(--muted);font-size:13px}.hero{border-bottom:1px solid var(--line);padding-bottom:28px}.lead{font-size:20px;font-weight:600}.stats{display:flex;flex-wrap:wrap;gap:12px;margin:20px 0}.stats span{border:1px solid var(--line);border-radius:10px;padding:8px 14px;background:var(--paper)}
.toolbar{display:flex;flex-wrap:wrap;gap:8px;margin-top:20px}label.search{display:block;margin-top:20px}input[type=search]{width:100%;padding:10px 12px;border:1px solid var(--line);border-radius:9px;background:var(--paper)}section{scroll-margin-top:24px;margin:32px 0}.card{background:var(--paper);padding:20px 24px;border:1px solid var(--line);border-radius:14px;margin:12px 0}summary{cursor:pointer;font-size:17px;font-weight:650}summary .meta{display:block;font-weight:400;margin-top:4px}ul{padding-left:22px}li{margin:7px 0;white-space:pre-wrap}.task{display:flex;gap:12px;align-items:flex-start}.task input{width:20px;height:20px;flex-shrink:0;margin-top:5px;accent-color:var(--accent)}.task input:checked+span .task-title{text-decoration:line-through;color:var(--muted)}.task-title{display:block;font-weight:650}.task .meta{display:block}.tag{color:var(--accent);font-size:13px;font-weight:600}.empty{color:var(--muted)}[hidden]{display:none!important}footer{border-top:1px solid var(--line);padding:20px 0;color:var(--muted);font-size:12px}
@media(max-width:760px){.layout{display:block;padding:20px 16px}aside{position:static}nav{display:flex;flex-wrap:wrap;gap:2px;margin:10px 0 24px}nav a{padding:6px 9px}.card{padding:18px}h2{font-size:21px}}
@media print{body{background:white;font-size:11pt}.layout{display:block;max-width:none;padding:0}aside,.toolbar,.search,#search-status,.interactive-note{display:none!important}.card{box-shadow:none;border-radius:0;break-inside:avoid;padding:10px}section{margin:18px 0}h1{font-size:25pt}a{color:inherit;text-decoration:none}summary{list-style:none}}
`;

// Static code only: exported content is escaped HTML, never inserted into JavaScript or innerHTML.
const script = `
const search = document.getElementById('search');
const cards = Array.from(document.querySelectorAll('[data-search]'));
const status = document.getElementById('search-status');
function filter() {
  const query = search.value.trim().normalize('NFKC').toLocaleLowerCase();
  let count = 0;
  for (const card of cards) {
    card.hidden = !!query && !card.textContent.normalize('NFKC').toLocaleLowerCase().includes(query);
    if (!card.hidden) {
      count++;
      if (query) { if (card.tagName === 'DETAILS') card.open = true; card.querySelectorAll('details').forEach(d => d.open = true); }
    }
  }
  status.textContent = query ? count + '개 항목이 검색되었습니다.' : '';
}
search.addEventListener('input', filter);
document.getElementById('expand').addEventListener('click', () => document.querySelectorAll('details:not([hidden])').forEach(d => d.open = true));
document.getElementById('collapse').addEventListener('click', () => document.querySelectorAll('details').forEach(d => d.open = false));
const tasks = Array.from(document.querySelectorAll('.task input'));
function progress() { document.getElementById('task-progress').textContent = tasks.filter(t => t.checked).length + ' / ' + tasks.length + '개 확인'; }
tasks.forEach(t => t.addEventListener('change', progress)); progress();
let printState;
function preparePrint() {
  if (printState) return;
  printState = Array.from(document.querySelectorAll('[data-search], details')).map(el => ({ el, hidden: el.hidden, open: el.open }));
  printState.forEach(s => { s.el.hidden = false; if (s.el.tagName === 'DETAILS') s.el.open = true; });
}
function finishPrint() {
  if (!printState) return;
  printState.forEach(s => { s.el.hidden = s.hidden; if (s.el.tagName === 'DETAILS') s.el.open = s.open; }); printState = undefined;
}
window.addEventListener('beforeprint', preparePrint); window.addEventListener('afterprint', finishPrint);
document.getElementById('print').addEventListener('click', () => { preparePrint(); window.print(); });
`;

export function meetingHtml(doc: NotesDocument): MeetingExport {
  const p = (value: unknown) => `<p>${html(value)}</p>`;
  const list = (values: readonly string[]) => values.length ? `<ul>${values.map((v) => `<li>${html(v)}</li>`).join("")}</ul>` : '<p class="empty">기록된 내용이 없습니다.</p>';
  const summary = `<article class="card" data-search>${p(doc.summary.overview)}<h3>참석자</h3>${list(doc.speakers.map((s) => `${speaker(doc, s.id)}${s.role ? ` · ${s.role}` : ""}`))}
    <h3>결정 사항</h3>${list(doc.summary.keyDecisions)}<h3>핵심 논의</h3>${list(doc.summary.keyDiscussions.map((d) => `${d.title}: ${d.detail}`))}
    <h3>리스크와 이슈</h3>${list(doc.summary.risksAndIssues)}<h3>다음 단계</h3>${list(doc.summary.nextSteps)}</article>`;
  const brief = doc.brief ? `<details class="card" data-search open><summary>핵심 결론과 결정 과정</summary>${p(doc.brief.headline)}${doc.brief.decisions.map((d) => `<h3>${html(d.decision)}</h3>${p(d.rationaleStatus === "supported" && d.process ? d.process : "결정 근거 미확인")}${d.evidence?.length ? `<details><summary>근거 발언 ${d.evidence.length}개</summary>${list(d.evidence.map((e) => `${time(e.start)} · ${speaker(doc, e.speaker)}: ${e.text}`))}</details>` : ""}`).join("")}</details>` : "";
  const agenda = doc.agenda.map((a, i) => `<details class="card" data-search open><summary>${i + 1}. ${html(a.title)}<span class="meta">${time(a.startSec)}–${time(a.endSec)}</span></summary>
    ${p(a.background)}<h3>논의</h3>${list(a.discussionPoints)}<h3>결정 사항</h3>${list(a.decisions)}<h3>미결 사항</h3>${list(a.openQuestions)}
    <p class="meta">참여자: ${html(a.participants.map((id) => speaker(doc, id)).join(", ") || "미기록")}</p></details>`).join("");
  const actions = doc.followUps.map((f) => `<article class="card" data-search><label class="task"><input type="checkbox"><span><span class="task-title">${html(f.title)}</span>
    <span class="meta">담당: ${html(speaker(doc, f.ownerSpeakerId, f.ownerName))} · 기한: ${html(f.dueHint || "미정")}</span>
    <span class="meta">우선순위: ${priority[f.priority] || "미정"} · ${f.status === "carried_over" ? `이월${f.carriedFrom ? ` (${html(f.carriedFrom)})` : ""}` : "신규"}</span></span></label></article>`).join("");
  const topics = doc.topics.map((t, i) => `<details class="card" data-search open><summary>${i + 1}. ${html(t.title)}<span class="meta">${time(t.startSec)}–${time(t.endSec)}</span></summary>${p(t.summary)}${t.keywords?.length ? `<p class="tag">${html(t.keywords.join(" · "))}</p>` : ""}</details>`).join("");
  const issues = doc.transcriptAnalysis?.quality?.issues ?? [];
  const glossary = doc.transcriptAnalysis?.glossary ?? [];
  const content = `<!doctype html>
<html lang="${doc.outputLanguage === "en" ? "en" : "ko"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="no-referrer"><title>${html(doc.title)} · 회의 요약</title><style>${stylesheet}</style></head>
<body><div class="layout"><aside><div class="brand">MEETING NOTES</div><nav aria-label="목차"><a href="#summary">회의 요약</a><a href="#agenda">안건</a><a href="#followups">F/U</a><a href="#transcript-summary">전사 요약</a></nav></aside><main>
<header class="hero"><div class="brand">회의 기록</div><h1>${html(doc.title)}</h1><p class="lead">${html(doc.summary.headline)}</p><p class="meta">${metadata(doc).map(html).join(" · ")}</p>
${doc.purpose ? p(doc.purpose) : ""}<div class="stats"><span>안건 <b>${doc.agenda.length}</b></span><span>F/U <b>${doc.followUps.length}</b></span><span>토픽 <b>${doc.topics.length}</b></span></div>
<label class="search" for="search">내용 검색<input id="search" type="search" placeholder="키워드, 담당자, 결정 사항" autocomplete="off"></label>
<div class="toolbar"><button id="expand" type="button">모두 펼치기</button><button id="collapse" type="button">모두 접기</button><button id="print" type="button">인쇄 / PDF 저장</button></div>
<p id="search-status" class="meta" role="status" aria-live="polite"></p></header>
<section id="summary"><h2>회의 요약</h2>${summary}${brief}</section>
<section id="agenda"><h2>안건</h2>${agenda || '<p class="empty">기록된 안건이 없습니다.</p>'}</section>
<section id="followups"><h2>F/U · 후속 조치</h2><p id="task-progress" class="meta" role="status" aria-live="polite"></p><p class="meta interactive-note">체크는 이 화면에서만 사용하며 앱에는 반영되지 않습니다. 파일을 다시 열면 초기화됩니다.</p>${actions || '<p class="empty">기록된 후속 조치가 없습니다.</p>'}</section>
<section id="transcript-summary"><h2>전사 요약</h2><p class="meta">전사에서 추출한 토픽별 요약입니다. 발언 전문은 포함하지 않습니다.</p>${topics || '<p class="empty">기록된 토픽별 요약이 없습니다.</p>'}
${issues.length ? `<article class="card" data-search><h3>전사 검토 사항</h3>${list(issues.map((i) => i.description))}</article>` : ""}
${glossary.length ? `<article class="card" data-search><h3>용어</h3>${list(glossary.map((g) => `${g.term}${g.normalized ? ` → ${g.normalized}` : ""}${g.notes ? `: ${g.notes}` : ""}`))}</article>` : ""}</section>
<footer>다운로드 시점의 회의 기록입니다. 인터넷 연결 없이 열 수 있습니다.</footer></main></div><script>${script}</script></body></html>`;
  return { content, filename: filename(doc.title, "회의요약", "html"), contentType: "text/html;charset=utf-8" };
}

export function downloadMeeting(exported: MeetingExport) {
  const url = URL.createObjectURL(new Blob(["\uFEFF", exported.content], { type: exported.contentType }));
  const anchor = document.createElement("a");
  anchor.href = url; anchor.download = exported.filename;
  document.body.appendChild(anchor);
  try { anchor.click(); } finally { anchor.remove(); setTimeout(() => URL.revokeObjectURL(url), 30_000); }
}
