import { JSDOM } from "jsdom";
import { expect, it, vi } from "vitest";
import { meetingHtml, meetingMarkdown } from "../meeting-export";
import { exportFixture } from "./meeting-export.fixture";

it("bundles summary, agenda and follow-ups, keeping transcript summaries in a separate Markdown file", () => {
  const doc = exportFixture();
  const all = meetingMarkdown(doc);
  expect(all.filename).toBe("제품 출시 점검_회의록.md");
  for (const phrase of ["## 회의 요약", "## 안건", "## F/U", "담당: 새 담당자", "기한: 금요일", "우선순위: 높음", "이월", "결정 근거 미확인", "최종 출시일", "- [ ] 검증 보고서 작성"]) expect(all.content).toContain(phrase);
  expect(all.content).not.toContain("이전 이름");
  expect(all.content).not.toContain("근거 없는 추측");
  expect(all.content).not.toContain("## 전사 요약");
  expect(all.content).not.toContain("회귀 테스트 항목을 확정했다");
  const transcript = meetingMarkdown(doc, "transcript-summary");
  expect(transcript.filename).toBe("제품 출시 점검_전사요약.md");
  for (const phrase of ["## 전사 요약", "1:00:05–1:02:00", "회귀 테스트 항목을 확정했다", "일부 발언에 잡음", "품질 보증"]) expect(transcript.content).toContain(phrase);
  expect(transcript.content).not.toContain("## 안건");
  expect(transcript.content).not.toContain("검증 보고서 작성");
});

it("handles older documents, empty results and unconfirmed speaker names honestly", () => {
  const doc = exportFixture(); delete doc.brief;
  doc.speakers[0]!.nameConfirmedByUser = false; doc.speakers[0]!.reviewRequired = true;
  expect(meetingMarkdown(doc).content).toContain("새 담당자 (이름 검토 필요)");
  doc.agenda = []; doc.followUps = []; doc.topics = [];
  for (const content of [meetingMarkdown(doc).content, meetingHtml(doc).content]) {
    expect(content).toContain("기록된 안건이 없습니다");
    expect(content).toContain("기록된 후속 조치가 없습니다");
    expect(content.replace(/<script>[\s\S]*?<\/script>/g, "")).not.toContain("undefined");
  }
  expect(meetingMarkdown(doc, "transcript-summary").content).toContain("기록된 토픽별 요약이 없습니다");
  delete doc.mindmap;
  expect(meetingHtml(doc).content).toContain("이 회의에는 저장된 마인드맵이 없습니다.");
});

it("escapes meeting text in HTML and Markdown and does not embed account data or remote assets", () => {
  const doc = exportFixture();
  const attack = '</title><script>window.exportAttack=true</script><img src="https://example.invalid/x" onerror="window.exportAttack=true">';
  doc.title = attack; doc.summary.overview = attack; doc.followUps[0]!.title = attack;
  doc.speakers[0]!.label = attack;
  doc.brief!.decisions[0]!.evidence[0]!.text = attack;
  doc.agenda[0]!.title = "![image](https://example.invalid/image)";
  Object.assign(doc, { audioUrl: "https://example.invalid/?X-Amz-Signature=private", ownerEmail: "private@example.invalid" });
  const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aR7sAAAAASUVORK5CYII=";
  const exported = meetingHtml(doc, { src: png, alt: attack, width: 1, height: 1 });
  const dom = new JSDOM(exported.content, { runScripts: "dangerously" });
  try {
    expect(dom.window.document.title).toContain(attack);
    expect(dom.window.exportAttack).toBeUndefined();
    expect(dom.window.document.querySelectorAll("script")).toHaveLength(1);
    const { document } = dom.window;
    expect(document.querySelectorAll("script[src], link[href], iframe, audio")).toHaveLength(0);
    expect(document.querySelectorAll("img")).toHaveLength(1);
    expect(document.querySelector("#summary > h2 + figure img")?.getAttribute("src")).toBe(png);
    expect(document.querySelector("#summary img")?.getAttribute("alt")).toBe(attack);
    document.getElementById("slide-zoom")!.click();
    expect(document.getElementById("slide-zoom")!.getAttribute("aria-pressed")).toBe("true");
    expect(dom.window.document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.getAttribute("content")).toContain("default-src 'none'");
    expect(exported.content).not.toContain("X-Amz-Signature");
    expect(exported.content).not.toContain("private@example.invalid");
    const markdown = meetingMarkdown(doc).content;
    expect(markdown).not.toContain("<script>");
    expect(markdown).toContain("!\\[image\\](https://example.invalid/image)");
    expect(exported.filename).not.toMatch(/[<>:"/\\|?*\u0000-\u001f]/);
  } finally { dom.window.close(); }
});

it("switches tabs accessibly, scopes search and disclosure, and restores the current tab after complete printing", () => {
  const dom = new JSDOM(meetingHtml(exportFixture()).content, { runScripts: "dangerously" });
  try {
    const { document, Event } = dom.window;
    const search = document.querySelector<HTMLInputElement>("#search")!;
    const visiblePanels = () => [...document.querySelectorAll<HTMLElement>('[role="tabpanel"]')].filter((p) => !p.hidden).map((p) => p.id);
    expect(visiblePanels()).toEqual(["summary"]);
    const summaryTab = document.querySelector<HTMLButtonElement>("#tab-summary")!;
    summaryTab.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    expect(visiblePanels()).toEqual(["agenda"]);
    expect(document.activeElement?.id).toBe("tab-agenda");
    expect(summaryTab.getAttribute("aria-selected")).toBe("false");
    document.activeElement!.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "End", bubbles: true }));
    expect(visiblePanels()).toEqual(["mindmap"]);
    document.activeElement!.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
    expect(visiblePanels()).toEqual(["transcript-summary"]);
    document.querySelector<HTMLButtonElement>("#collapse")!.click();
    expect(document.querySelectorAll("#transcript-summary details[open]")).toHaveLength(0);
    search.value = "회귀 테스트"; search.dispatchEvent(new Event("input"));
    expect(document.querySelector<HTMLDetailsElement>("#transcript-summary details")!.open).toBe(true);
    expect(document.querySelector<HTMLElement>("#agenda")!.hidden).toBe(true);
    expect(document.querySelector("#search-status")!.textContent).toContain("검색되었습니다");
    search.value = "검색결과없음"; search.dispatchEvent(new Event("input"));
    expect(document.querySelector("#search-status")!.textContent).toBe("0개 항목이 검색되었습니다.");
    dom.window.print = vi.fn(); document.querySelector<HTMLButtonElement>("#print")!.click();
    expect(dom.window.print).toHaveBeenCalledOnce();
    expect(document.querySelectorAll("[data-search][hidden]")).toHaveLength(0);
    expect(visiblePanels()).toHaveLength(5);
    expect([...document.querySelectorAll("details")].every((d) => d.open)).toBe(true);
    dom.window.dispatchEvent(new Event("afterprint"));
    expect(visiblePanels()).toEqual(["transcript-summary"]);
    expect(search.value).toBe("검색결과없음");
    expect(document.querySelector<HTMLElement>("#transcript-summary details")!.hidden).toBe(true);
    document.querySelector<HTMLButtonElement>("#tab-followups")!.click();
    expect(search.value).toBe("");
    expect(visiblePanels()).toEqual(["followups"]);
    expect(document.activeElement?.id).toBe("tab-followups");
    document.querySelector<HTMLButtonElement>("#expand")!.click();
    const checkbox = document.querySelector<HTMLInputElement>('.task input')!;
    checkbox.click();
    expect(document.querySelector("#task-progress")!.textContent).toBe("1 / 1개 확인");
    document.querySelector<HTMLButtonElement>("#tab-agenda")!.click();
    document.querySelector<HTMLButtonElement>("#tab-followups")!.click();
    expect(checkbox.checked).toBe(true);
  } finally { dom.window.close(); }
});

it("exports the mind map hierarchy and safely searches, expands and prints its branches offline", () => {
  const doc = exportFixture();
  const label = "출시 조건 <승인> & 테스트";
  doc.mindmap = {
    nodes: [
      { id: "decision1", kind: "decision", label, parentId: "a1" },
      { id: "root", kind: "root", label: "출시 점검" },
      { id: "a1", kind: "agenda", label: "품질 점검", parentId: "root" },
      { id: "a2", kind: "followup", label: "다음 회의 준비", parentId: "root" },
    ],
    review: { verdict: "pass", findings: [] },
  };
  const dom = new JSDOM(meetingHtml(doc).content, { runScripts: "dangerously" });
  try {
    const { document, Event } = dom.window;
    document.getElementById("tab-mindmap")!.click();
    const panel = document.getElementById("mindmap")!;
    const branches = [...panel.querySelectorAll<HTMLLIElement>("[data-search]")];
    expect(panel.hidden).toBe(false);
    expect(panel.querySelector(".map-root")?.textContent).toBe("출시 점검");
    expect(branches).toHaveLength(2);
    expect(branches[0]!.querySelector("summary")?.textContent).toContain("품질 점검");
    expect(branches[0]!.querySelector(".map-leaf")?.textContent).toContain(label);
    expect(panel.querySelector("승인")).toBeNull();
    const branch = branches[0]!.querySelector("details")!;
    document.getElementById("collapse")!.click();
    expect(branch.open).toBe(false);
    const search = document.querySelector<HTMLInputElement>("#search")!;
    search.value = "승인";
    search.dispatchEvent(new Event("input"));
    expect(branch.open).toBe(true);
    expect(branches.map((item) => item.hidden)).toEqual([false, true]);
    dom.window.dispatchEvent(new Event("beforeprint"));
    expect(branches.every((item) => !item.hidden)).toBe(true);
    dom.window.dispatchEvent(new Event("afterprint"));
    expect(branches[1]!.hidden).toBe(true);
  } finally { dom.window.close(); }
});

it("keeps everyday punctuation readable and does not add HTML entities to ordinary prose", () => {
  const doc = exportFixture();
  const prose = "GPU 캐파 부족(G7 계열), 메모리(FP8/INT8) 및 model_name v1.2를 논의했다. 사용량 확인(S4)과 API 우선 검증(S5)을 제안했다. R&D 팀은 메모리 < 8GB, 캐시 <16GB 조건을 검토한다.";
  doc.summary.overview = prose;
  for (const section of ["meeting", "transcript-summary"] as const) {
    const content = meetingMarkdown(doc, section).content;
    expect(content).toContain(prose);
    expect(content).not.toMatch(/\\[()._]/);
    expect(content).not.toContain("R&amp;D");
  }
});

it("uses stable speaker badges across tabs and renders recorded evidence as quotes", () => {
  const doc = exportFixture();
  const dom = new JSDOM(meetingHtml(doc).content);
  try {
    const document = dom.window.document;
    const badges = [...document.querySelectorAll('[data-speaker="S1"]')];
    expect(badges.length).toBeGreaterThanOrEqual(4);
    expect(new Set(badges.map((badge) => badge.className)).size).toBe(1);
    expect(document.querySelector('[data-speaker="S2"]')!.className).not.toBe(badges[0]!.className);
    expect(document.querySelectorAll("blockquote")).toHaveLength(2);
    expect(document.querySelector("blockquote")!.textContent).toBe("검증 일정을 먼저 정해야 합니다.");
    expect(document.querySelector("figcaption")!.textContent).toContain("새 담당자");
    expect(document.querySelector("figcaption")!.textContent).toContain("01:03");
    expect(meetingMarkdown(doc).content).toContain("> **01:03 · 새 담당자**\n> 검증 일정을 먼저 정해야 합니다.");
    const colors = badges.map((badge) => badge.className);
    doc.speakers.reverse(); doc.speakers.find((s) => s.id === "S1")!.label = "변경된 이름";
    const renamed = new JSDOM(meetingHtml(doc).content);
    try { expect([...renamed.window.document.querySelectorAll('[data-speaker="S1"]')].map((badge) => badge.className)).toEqual(colors); }
    finally { renamed.window.close(); }
  } finally { dom.window.close(); }
});

it("keeps Unicode filenames within common filesystem byte limits", () => {
  const doc = exportFixture(); doc.title = "회의😀".repeat(100);
  const name = meetingHtml(doc).filename;
  expect(new TextEncoder().encode(name).length).toBeLessThan(255);
  expect(name).toMatch(/_회의요약\.html$/);
});
