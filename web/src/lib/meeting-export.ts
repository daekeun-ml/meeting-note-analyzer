import type { MindMap, NotesDocument } from "@meeting-notes/shared";
import { mindMapKinds, mindMapTree, type MindMapBranch } from "./mind-map-tree";
import { meetingSlide } from "./meeting-slide";

export type MeetingMarkdownSection = "meeting" | "transcript-summary";
export interface MeetingExport { content: string; filename: string; contentType: string }
const titles = { meeting: "회의록", "transcript-summary": "전사요약" };
const priority = { high: "높음", medium: "보통", low: "낮음" };
const text = (value: unknown) => String(value ?? "");
const html = (value: unknown) => text(value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
// Keep ordinary prose punctuation. Neutralize HTML, links/images and block openers,
// without littering sentences and technical terms with escaped dots or parentheses.
const md = (value: unknown) => text(value).replace(/\r\n?/g, "\n")
  .replace(/\\/g, "\\\\").replace(/&(?=(?:#\d+|#x[\da-f]+|[a-z][\da-z]*);)/gi, "&amp;").replace(/<(?=[a-z/!?])/gi, "&lt;")
  .replace(/[\[\]]/g, "\\$&")
  .replace(/^([ \t]*)(#{1,6}(?=\s|$)|>|[+*-](?=\s|$))/gm, "$1\\$2")
  .replace(/^([ \t]*\d{1,9})([.)])(?=\s|$)/gm, "$1\\$2")
  .replace(/^([ \t]*)(`{3,}|~{3,}|={2,}|-{2,}|(?:_[ \t]*){3,}|(?:\*[ \t]*){3,})/gm, (_match, indent: string, marker: string) => indent + Array.from(marker).map((c) => /\s/.test(c) ? c : `\\${c}`).join(""));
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

export function meetingMarkdown(doc: NotesDocument, section: MeetingMarkdownSection = "meeting"): MeetingExport {
  const out = [`# ${heading(doc.title)} — ${titles[section]}`, "", ...metadata(doc).map((v) => md(v)), ""];
  if (section === "meeting") {
    out.push("## 회의 요약", "", md(doc.summary.headline), "", md(doc.summary.overview), "",
      "### 참석자", lines(doc.speakers.map((s) => `${speaker(doc, s.id)}${s.role ? ` · ${s.role}` : ""}`)), "",
      "### 결정 사항", lines(doc.summary.keyDecisions), "", "### 핵심 논의",
      lines(doc.summary.keyDiscussions.map((d) => `${d.title}: ${d.detail}`)), "", "### 리스크와 이슈", lines(doc.summary.risksAndIssues), "",
      "### 다음 단계", lines(doc.summary.nextSteps), "");
    if (doc.brief) out.push("### 핵심 결론과 결정 과정", md(doc.brief.headline), "", ...doc.brief.decisions.flatMap((d) => [
      `- ${md(d.decision).replace(/\n/g, "\n  ")}`,
      `  ${md(d.rationaleStatus === "supported" && d.process ? d.process : "결정 근거 미확인").replace(/\n/g, "\n  ")}`, "",
      ...(d.evidence ?? []).flatMap((e) => [`> **${md(`${time(e.start)} · ${speaker(doc, e.speaker)}`)}**`, ...md(e.text).split("\n").map((line) => `> ${line}`), ""]),
    ]));
  }
  if (section === "meeting") out.push(...agendaMarkdown(doc), ...followUpsMarkdown(doc));
  else out.push(...transcriptMarkdown(doc));
  return { content: out.join("\n").trimEnd() + "\n", filename: filename(doc.title, titles[section], "md"), contentType: "text/markdown;charset=utf-8" };
}

function mindMapHtml(map?: MindMap): string {
  const root = mindMapTree(map?.nodes ?? []);
  if (!root) {
    if (map?.outline?.trim()) return `<pre class="map-outline" data-search>${html(map.outline)}</pre>`;
    return '<p class="empty">이 회의에는 저장된 마인드맵이 없습니다.</p>';
  }

  function renderBranch({ node, children }: MindMapBranch, searchable: boolean): string {
    const kind = mindMapKinds[node.kind]?.label ?? "항목";
    const label = `<span class="map-kind" data-kind="${html(node.kind)}">${html(kind)}</span> ${html(node.label)}`;
    const item = children.length
      ? `<details open><summary>${label}</summary><ul>${children.map((child) => renderBranch(child, false)).join("")}</ul></details>`
      : `<div class="map-leaf">${label}</div>`;
    return `<li${searchable ? " data-search" : ""}>${item}</li>`;
  }

  const branches = root.children.map((child) => renderBranch(child, true)).join("");
  return `<div class="map-tree"><div class="map-root"${branches ? "" : " data-search"}>${html(root.node.label)}</div>
    ${branches ? `<ul>${branches}</ul>` : ""}</div>`;
}

const stylesheet = `
:root{color-scheme:light;--ink:#18243b;--muted:#58677b;--line:#dce3ec;--accent:#2356ac;--paper:#fff;--bg:#f3f5f9}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.7 system-ui,-apple-system,"Noto Sans KR",sans-serif;overflow-wrap:anywhere}
a{color:var(--accent)}button,input{font:inherit}button{cursor:pointer;background:var(--paper);color:var(--ink);border:1px solid var(--line);border-radius:9px;padding:8px 13px}button:hover{border-color:var(--accent)}button:focus-visible,input:focus-visible,a:focus-visible{outline:3px solid #81a9ef;outline-offset:3px}
.layout{max-width:1040px;margin:auto;padding:32px 24px}.brand{font-size:12px;letter-spacing:.16em;font-weight:800;color:var(--accent)}
.tabs{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(max-content,1fr);overflow-x:auto;gap:6px;padding:6px;background:#e5ecf5;border-radius:13px;margin-top:24px}.tabs button{border-color:transparent;background:transparent;font-weight:650;white-space:nowrap;padding:10px 6px}.tabs button[aria-selected=true]{background:var(--accent);color:white}.tab-panel:focus-visible{outline:3px solid #81a9ef;outline-offset:5px}
.map-tree{--branch-line:#a9b9cc;--indent:clamp(14px,3vw,34px);margin:16px 0}
.map-root,.map-tree summary,.map-leaf{width:fit-content;max-width:100%;padding:6px 12px;border:1px solid var(--line);border-radius:8px;background:white;line-height:1.5}
.map-root{background:var(--accent);color:white;font-weight:700}.map-tree summary,.map-leaf{font-size:15px}.map-tree summary:focus-visible{outline:3px solid #81a9ef}
.map-tree ul{list-style:none;margin:0 0 0 12px;padding:0}.map-tree li{position:relative;margin:0;padding:8px 0 0 var(--indent);white-space:normal}
.map-tree li::before,.map-tree li::after{content:"";position:absolute;left:0}.map-tree li::before{top:0;bottom:0;border-left:1px solid var(--branch-line)}.map-tree li:last-child::before{bottom:auto;height:25px}
.map-tree li::after{top:25px;width:var(--indent);border-top:1px solid var(--branch-line)}
.map-kind{display:inline-block;font-size:12px;font-weight:650;color:#475569;margin-right:4px}.map-kind[data-kind=agenda]{color:#2356ac}.map-kind[data-kind=decision]{color:#116849}.map-kind[data-kind=followup]{color:#6230a4}.map-kind[data-kind=risk]{color:#9c2348}.map-kind[data-kind=question]{color:#805611}
.map-outline{white-space:pre-wrap;overflow-wrap:anywhere}.map-tree summary,.map-root,.map-leaf{break-inside:avoid}
.summary-slide{margin:0 0 18px;break-inside:avoid}.slide-viewport{overflow:auto;border:1px solid var(--line);border-radius:10px}.slide-viewport img{display:block;width:100%;height:auto}.summary-slide.zoomed img{width:var(--slide-width);max-width:none}.summary-slide figcaption{justify-content:flex-end;margin:4px 0}.summary-slide button{padding:5px 10px}
@media print{.summary-slide figcaption{display:none}.slide-viewport{overflow:visible}.summary-slide.zoomed img,.slide-viewport img{width:100%;max-height:220mm;object-fit:contain}}
.people{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}.person{--person-ink:#475569;--person-bg:#f1f5f9;display:inline-flex;align-items:center;gap:6px;max-width:100%;border-radius:8px;padding:3px 8px;background:var(--person-bg);color:var(--person-ink);font-size:13px;vertical-align:middle}.person-icon{flex-shrink:0}.person-id{font-size:11px;font-weight:700}.person-role{color:var(--muted);font-size:12px}.person-0{--person-ink:#1d4ed8;--person-bg:#eff6ff}.person-1{--person-ink:#0f766e;--person-bg:#f0fdfa}.person-2{--person-ink:#7e22ce;--person-bg:#faf5ff}.person-3{--person-ink:#a16207;--person-bg:#fffbeb}.person-4{--person-ink:#be123c;--person-bg:#fff1f2}.person-5{--person-ink:#0369a1;--person-bg:#f0f9ff}
.evidence{margin:14px 0;padding:14px 18px;border-left:4px solid var(--person-ink,#64748b);background:var(--person-bg,#f8fafc);border-radius:0 10px 10px 0}blockquote{margin:0;font-size:15px;line-height:1.8}blockquote p{margin:0;white-space:pre-wrap}figcaption{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-top:12px;color:var(--muted);font-size:12px}.evidence .person{padding-left:0}.task-owner{display:block;margin-top:7px}.participants{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:16px}
h1{font-size:clamp(28px,4vw,44px);line-height:1.3;letter-spacing:-.04em;margin:14px 0}h2{font-size:24px;margin:0 0 20px}h3{font-size:17px;margin:20px 0 8px}p{margin:8px 0;white-space:pre-wrap}.muted,.meta{color:var(--muted);font-size:13px}.hero{border-bottom:1px solid var(--line);padding-bottom:28px}.lead{font-size:20px;font-weight:600}.stats{display:flex;flex-wrap:wrap;gap:12px;margin:20px 0}.stats span{border:1px solid var(--line);border-radius:10px;padding:8px 14px;background:var(--paper)}
.toolbar{display:flex;flex-wrap:wrap;gap:8px;margin-top:20px}label.search{display:block;margin-top:20px}input[type=search]{width:100%;padding:10px 12px;border:1px solid var(--line);border-radius:9px;background:var(--paper)}section{scroll-margin-top:24px;margin:32px 0}.card{background:var(--paper);padding:20px 24px;border:1px solid var(--line);border-radius:14px;margin:12px 0}summary{cursor:pointer;font-size:17px;font-weight:650}summary .meta{display:block;font-weight:400;margin-top:4px}ul{padding-left:22px}li{margin:7px 0;white-space:pre-wrap}.task{display:flex;gap:12px;align-items:flex-start}.task input{width:20px;height:20px;flex-shrink:0;margin-top:5px;accent-color:var(--accent)}.task input:checked+span .task-title{text-decoration:line-through;color:var(--muted)}.task-title{display:block;font-weight:650}.task .meta{display:block}.tag{color:var(--accent);font-size:13px;font-weight:600}.empty{color:var(--muted)}[hidden]{display:none!important}footer{border-top:1px solid var(--line);padding:20px 0;color:var(--muted);font-size:12px}
@media(max-width:760px){.layout{padding:20px 16px}.tabs button{font-size:14px}.card{padding:18px}h2{font-size:21px}.evidence{padding:12px}}
@media(max-width:480px){.tabs{grid-auto-columns:auto;gap:2px;padding:4px}.tabs button{font-size:13px;padding:10px 3px}}
@media print{.map-root{background:white;color:var(--ink);border-color:var(--accent)}}
@media print{body{background:white;font-size:11pt}.layout{max-width:none;padding:0}.controls,.interactive-note{display:none!important}.card{box-shadow:none;border-radius:0;break-inside:avoid;padding:10px}.evidence{break-inside:avoid}section{margin:18px 0}h1{font-size:25pt}a{color:inherit;text-decoration:none}summary{list-style:none}}
`;

// Static code only: exported content is escaped HTML, never inserted into JavaScript or innerHTML.
const script = `
const search = document.getElementById('search');
const cards = Array.from(document.querySelectorAll('[data-search]'));
const status = document.getElementById('search-status');
const tabs = Array.from(document.querySelectorAll('[role=tab]'));
const panels = Array.from(document.querySelectorAll('[role=tabpanel]'));
let activePanel = panels[0];
function filter() {
  const query = search.value.trim().normalize('NFKC').toLocaleLowerCase();
  let count = 0;
  for (const card of cards) {
    if (!activePanel.contains(card)) { card.hidden = false; continue; }
    card.hidden = !!query && !card.textContent.normalize('NFKC').toLocaleLowerCase().includes(query);
    if (!card.hidden) {
      count++;
      if (query) { if (card.tagName === 'DETAILS') card.open = true; card.querySelectorAll('details').forEach(d => d.open = true); }
    }
  }
  status.textContent = query ? count + '개 항목이 검색되었습니다.' : '';
}
function activate(tab, focus = false) {
  tabs.forEach(t => { const selected = t === tab; t.setAttribute('aria-selected', String(selected)); t.tabIndex = selected ? 0 : -1; });
  activePanel = document.getElementById(tab.getAttribute('aria-controls'));
  panels.forEach(panel => panel.hidden = panel !== activePanel);
  search.value = ''; filter();
  if (focus) tab.focus();
}
tabs.forEach((tab, index) => {
  tab.addEventListener('click', () => activate(tab, true));
  tab.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const next = event.key === 'ArrowRight' ? (index + 1) % tabs.length : event.key === 'ArrowLeft' ? (index + tabs.length - 1) % tabs.length : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : -1;
    if (next >= 0) { event.preventDefault(); activate(tabs[next], true); }
  });
});
activate(tabs[0]);
const slideZoom = document.getElementById('slide-zoom');
slideZoom?.addEventListener('click', () => {
  const zoomed = slideZoom.closest('figure').classList.toggle('zoomed');
  slideZoom.setAttribute('aria-pressed', String(zoomed));
  slideZoom.textContent = zoomed ? '화면에 맞추기' : '슬라이드 크게 보기';
});
search.addEventListener('input', filter);
document.getElementById('expand').addEventListener('click', () => activePanel.querySelectorAll('details:not([hidden])').forEach(d => d.open = true));
document.getElementById('collapse').addEventListener('click', () => activePanel.querySelectorAll('details').forEach(d => d.open = false));
const tasks = Array.from(document.querySelectorAll('.task input'));
function progress() { document.getElementById('task-progress').textContent = tasks.filter(t => t.checked).length + ' / ' + tasks.length + '개 확인'; }
tasks.forEach(t => t.addEventListener('change', progress)); progress();
let printState;
function preparePrint() {
  if (printState) return;
  printState = Array.from(document.querySelectorAll('[role=tabpanel], [data-search], details')).map(el => ({ el, hidden: el.hidden, open: el.open }));
  printState.forEach(s => { s.el.hidden = false; if (s.el.tagName === 'DETAILS') s.el.open = true; });
}
function finishPrint() {
  if (!printState) return;
  printState.forEach(s => { s.el.hidden = s.hidden; if (s.el.tagName === 'DETAILS') s.el.open = s.open; }); printState = undefined;
}
window.addEventListener('beforeprint', preparePrint); window.addEventListener('afterprint', finishPrint);
document.getElementById('print').addEventListener('click', () => { preparePrint(); window.print(); });
`;

export function meetingHtml(doc: NotesDocument, slide = meetingSlide(doc)): MeetingExport {
  const p = (value: unknown) => `<p>${html(value)}</p>`;
  const list = (values: readonly string[]) => values.length ? `<ul>${values.map((v) => `<li>${html(v)}</li>`).join("")}</ul>` : '<p class="empty">기록된 내용이 없습니다.</p>';
  const symbols = ["●", "◆", "▲", "■", "✦", "⬟"];
  function identity(id?: string, fallback?: string) {
    const matches = doc.speakers.filter((s) => s.label === (id || fallback));
    const person = doc.speakers.find((s) => s.id === id) ?? (matches.length === 1 ? matches[0] : undefined);
    const key = person?.id || id;
    const tone = key ? (Array.from(key).reduce((hash, c) => (hash * 31 + c.codePointAt(0)!) >>> 0, 0) % symbols.length) : -1;
    return { person, key, tone, label: speaker(doc, person?.id || id, fallback) };
  }
  function personBadge(id?: string, fallback?: string, role = false) {
    const { person, key, tone, label } = identity(id, fallback);
    return `<span class="person person-${tone}"${key ? ` data-speaker="${html(key)}"` : ""}><span class="person-icon" aria-hidden="true">${symbols[tone] || "○"}</span><span>${html(label)}</span>${key && key !== label ? `<span class="person-id">${html(key)}</span>` : ""}${role && person?.role ? `<span class="person-role">${html(person.role)}</span>` : ""}</span>`;
  }
  const quote = (e: NonNullable<NotesDocument["brief"]>["decisions"][number]["evidence"][number]) => `<figure class="evidence person-${identity(e.speaker).tone}"><blockquote>${p(e.text)}</blockquote><figcaption>${personBadge(e.speaker)}<span>${time(e.start)}</span></figcaption></figure>`;
  const slideFigure = slide ? `<figure class="summary-slide" style="--slide-width:${slide.width}px" aria-label="회의 요약 슬라이드" data-search>
    <div class="slide-viewport"><img src="${html(slide.src)}" width="${slide.width}" height="${slide.height}" alt="${html(slide.alt)}"></div>
    <figcaption><span hidden>${html(slide.alt)}</span><button type="button" id="slide-zoom" aria-pressed="false">슬라이드 크게 보기</button></figcaption></figure>` : "";
  const summary = `<article class="card" data-search><p class="lead">${html(doc.summary.headline)}</p>${doc.purpose ? p(doc.purpose) : ""}${p(doc.summary.overview)}
    <h3>결정 사항</h3>${list(doc.summary.keyDecisions)}<h3>핵심 논의</h3>${list(doc.summary.keyDiscussions.map((d) => `${d.title}: ${d.detail}`))}
    <h3>리스크와 이슈</h3>${list(doc.summary.risksAndIssues)}<h3>다음 단계</h3>${list(doc.summary.nextSteps)}</article>`;
  const brief = doc.brief ? `<details class="card" data-search open><summary>핵심 결론과 결정 과정</summary>${p(doc.brief.headline)}${doc.brief.decisions.map((d) => `<h3>${html(d.decision)}</h3>${p(d.rationaleStatus === "supported" && d.process ? d.process : "결정 근거 미확인")}${d.evidence?.length ? `<details><summary>근거 발언 ${d.evidence.length}개</summary>${d.evidence.map(quote).join("")}</details>` : ""}`).join("")}</details>` : "";
  const agenda = doc.agenda.map((a, i) => `<details class="card" data-search open><summary>${i + 1}. ${html(a.title)}<span class="meta">${time(a.startSec)}–${time(a.endSec)}</span></summary>
    ${p(a.background)}<h3>논의</h3>${list(a.discussionPoints)}<h3>결정 사항</h3>${list(a.decisions)}<h3>미결 사항</h3>${list(a.openQuestions)}
    <div class="participants"><span class="meta">참여자:</span>${a.participants.map((id) => personBadge(id)).join("") || '<span class="meta">미기록</span>'}</div></details>`).join("");
  const actions = doc.followUps.map((f) => `<article class="card" data-search><label class="task"><input type="checkbox"><span><span class="task-title">${html(f.title)}</span>
    <span class="task-owner">담당: ${personBadge(f.ownerSpeakerId, f.ownerName)}</span><span class="meta">기한: ${html(f.dueHint || "미정")}</span>
    <span class="meta">우선순위: ${priority[f.priority] || "미정"} · ${f.status === "carried_over" ? `이월${f.carriedFrom ? ` (${html(f.carriedFrom)})` : ""}` : "신규"}</span></span></label></article>`).join("");
  const topics = doc.topics.map((t, i) => `<details class="card" data-search open><summary>${i + 1}. ${html(t.title)}<span class="meta">${time(t.startSec)}–${time(t.endSec)}</span></summary>${p(t.summary)}${t.keywords?.length ? `<p class="tag">${html(t.keywords.join(" · "))}</p>` : ""}</details>`).join("");
  const issues = doc.transcriptAnalysis?.quality?.issues ?? [];
  const glossary = doc.transcriptAnalysis?.glossary ?? [];
  const content = `<!doctype html>
<html lang="${doc.outputLanguage === "en" ? "en" : "ko"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; script-src 'unsafe-inline'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="no-referrer"><title>${html(doc.title)} · 회의 요약</title><style>${stylesheet}</style></head>
<body><div class="layout"><main>
<header class="hero"><div class="brand">회의 기록</div><h1>${html(doc.title)}</h1><p class="meta">${metadata(doc).map(html).join(" · ")}</p>
<div class="stats"><span>안건 <b>${doc.agenda.length}</b></span><span>F/U <b>${doc.followUps.length}</b></span><span>토픽 <b>${doc.topics.length}</b></span></div>
<h3>참석자</h3><div class="people" aria-label="참석자">${doc.speakers.map((s) => personBadge(s.id, undefined, true)).join("") || '<span class="empty">기록된 참석자가 없습니다.</span>'}</div></header>
<div class="controls"><div class="tabs" role="tablist" aria-label="회의 기록">
${[["summary", "회의 요약"], ["agenda", "안건"], ["followups", "F/U"], ["transcript-summary", "전사 요약"], ["mindmap", "마인드맵"]].map(([id, label], i) => `<button type="button" id="tab-${id}" role="tab" aria-controls="${id}" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}">${label}</button>`).join("")}</div>
<label class="search" for="search">현재 탭 검색<input id="search" type="search" placeholder="키워드, 담당자, 결정 사항" autocomplete="off"></label>
<div class="toolbar"><button id="expand" type="button">모두 펼치기</button><button id="collapse" type="button">모두 접기</button><button id="print" type="button">인쇄 / PDF 저장</button></div>
<p id="search-status" class="meta" role="status" aria-live="polite"></p></div>
<section class="tab-panel" role="tabpanel" aria-labelledby="tab-summary" tabindex="0" id="summary"><h2>회의 요약</h2>${slideFigure}${summary}${brief}</section>
<section class="tab-panel" role="tabpanel" aria-labelledby="tab-agenda" tabindex="0" id="agenda"><h2>안건</h2>${agenda || '<p class="empty">기록된 안건이 없습니다.</p>'}</section>
<section class="tab-panel" role="tabpanel" aria-labelledby="tab-followups" tabindex="0" id="followups"><h2>F/U · 후속 조치</h2><p id="task-progress" class="meta" role="status" aria-live="polite"></p><p class="meta interactive-note">체크는 이 화면에서만 사용하며 앱에는 반영되지 않습니다. 파일을 다시 열면 초기화됩니다.</p>${actions || '<p class="empty">기록된 후속 조치가 없습니다.</p>'}</section>
<section class="tab-panel" role="tabpanel" aria-labelledby="tab-transcript-summary" tabindex="0" id="transcript-summary"><h2>전사 요약</h2><p class="meta">전사에서 추출한 토픽별 요약입니다. 발언 전문은 포함하지 않습니다.</p>${topics || '<p class="empty">기록된 토픽별 요약이 없습니다.</p>'}
${issues.length ? `<article class="card" data-search><h3>전사 검토 사항</h3>${list(issues.map((i) => i.description))}</article>` : ""}
${glossary.length ? `<article class="card" data-search><h3>용어</h3>${list(glossary.map((g) => `${g.term}${g.normalized ? ` → ${g.normalized}` : ""}${g.notes ? `: ${g.notes}` : ""}`))}</article>` : ""}</section>
<section class="tab-panel" role="tabpanel" aria-labelledby="tab-mindmap" tabindex="0" id="mindmap"><h2>마인드맵</h2>${mindMapHtml(doc.mindmap)}</section>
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
