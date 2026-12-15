import { JSDOM } from "jsdom";
import { expect, it, vi } from "vitest";
import { meetingHtml, meetingMarkdown } from "../meeting-export";
import { exportFixture } from "./meeting-export.fixture";

it("exports complete and separate Markdown sections using current names and source times", () => {
  const doc = exportFixture();
  const all = meetingMarkdown(doc);
  expect(all.filename).toBe("제품 출시 점검_회의요약.md");
  for (const phrase of ["## 회의 요약", "## 안건", "## F/U", "## 전사 요약", "담당: 새 담당자", "기한: 금요일", "우선순위: 높음", "이월", "1:00:05–1:02:00", "회귀 테스트 항목을 확정했다", "결정 근거 미확인", "일부 발언에 잡음", "품질 보증"]) expect(all.content).toContain(phrase);
  expect(all.content).not.toContain("이전 이름");
  expect(all.content).not.toContain("근거 없는 추측");
  expect(meetingMarkdown(doc, "agenda").content).toContain("최종 출시일");
  expect(meetingMarkdown(doc, "agenda").content).not.toContain("검증 보고서 작성");
  expect(meetingMarkdown(doc, "followups").content).toContain("- [ ] 검증 보고서 작성");
  expect(meetingMarkdown(doc, "followups").content).not.toContain("회귀 테스트 항목을 확정했다");
  expect(meetingMarkdown(doc, "transcript-summary").content).toContain("검증 범위 확인");
  expect(meetingMarkdown(doc, "transcript-summary").content).not.toContain("검증 보고서 작성");
});

it("handles older documents, empty results and unconfirmed speaker names honestly", () => {
  const doc = exportFixture(); delete doc.brief;
  doc.speakers[0]!.nameConfirmedByUser = false; doc.speakers[0]!.reviewRequired = true;
  expect(meetingMarkdown(doc).content).toContain("새 담당자 \\(이름 검토 필요\\)");
  doc.agenda = []; doc.followUps = []; doc.topics = [];
  for (const content of [meetingMarkdown(doc).content, meetingHtml(doc).content]) {
    expect(content).toContain("기록된 안건이 없습니다");
    expect(content).toContain("기록된 후속 조치가 없습니다");
    expect(content).toContain("기록된 토픽별 요약이 없습니다");
    expect(content.replace(/<script>[\s\S]*?<\/script>/g, "")).not.toContain("undefined");
  }
});

it("escapes meeting text in HTML and Markdown and does not embed account data or remote assets", () => {
  const doc = exportFixture();
  const attack = '</title><script>window.exportAttack=true</script><img src="https://example.invalid/x" onerror="window.exportAttack=true">';
  doc.title = attack; doc.summary.overview = attack; doc.followUps[0]!.title = attack;
  doc.agenda[0]!.title = "![image](https://example.invalid/image)";
  Object.assign(doc, { audioUrl: "https://example.invalid/?X-Amz-Signature=private", ownerEmail: "private@example.invalid" });
  const exported = meetingHtml(doc);
  const dom = new JSDOM(exported.content, { runScripts: "dangerously" });
  try {
    expect(dom.window.document.title).toContain(attack);
    expect(dom.window.exportAttack).toBeUndefined();
    expect(dom.window.document.querySelectorAll("script")).toHaveLength(1);
    expect(dom.window.document.querySelectorAll("script[src], link[href], img, iframe, audio")).toHaveLength(0);
    expect(dom.window.document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.getAttribute("content")).toContain("default-src 'none'");
    expect(exported.content).not.toContain("X-Amz-Signature");
    expect(exported.content).not.toContain("private@example.invalid");
    const markdown = meetingMarkdown(doc).content;
    expect(markdown).not.toContain("<script>");
    expect(markdown).toContain("\\!\\[image\\]\\(https://example\\.invalid/image\\)");
    expect(exported.filename).not.toMatch(/[<>:"/\\|?*\u0000-\u001f]/);
  } finally { dom.window.close(); }
});

it("runs search, disclosure, action checkboxes and complete printing offline", () => {
  const dom = new JSDOM(meetingHtml(exportFixture()).content, { runScripts: "dangerously" });
  try {
    const { document, Event } = dom.window;
    const search = document.querySelector<HTMLInputElement>("#search")!;
    document.querySelector<HTMLButtonElement>("#collapse")!.click();
    expect(document.querySelectorAll("details[open]")).toHaveLength(0);
    search.value = "회귀 테스트"; search.dispatchEvent(new Event("input"));
    expect(document.querySelector<HTMLDetailsElement>("#transcript-summary details")!.open).toBe(true);
    expect(document.querySelector<HTMLElement>("#agenda details")!.hidden).toBe(true);
    expect(document.querySelector("#search-status")!.textContent).toContain("검색되었습니다");
    search.value = "검색결과없음"; search.dispatchEvent(new Event("input"));
    expect(document.querySelector("#search-status")!.textContent).toBe("0개 항목이 검색되었습니다.");
    dom.window.print = vi.fn(); document.querySelector<HTMLButtonElement>("#print")!.click();
    expect(dom.window.print).toHaveBeenCalledOnce();
    expect(document.querySelectorAll("[data-search][hidden]")).toHaveLength(0);
    expect([...document.querySelectorAll("details")].every((d) => d.open)).toBe(true);
    dom.window.dispatchEvent(new Event("afterprint"));
    expect(document.querySelector<HTMLElement>("#agenda details")!.hidden).toBe(true);
    search.value = ""; search.dispatchEvent(new Event("input"));
    document.querySelector<HTMLButtonElement>("#expand")!.click();
    expect(document.querySelectorAll("[hidden]")).toHaveLength(0);
    const checkbox = document.querySelector<HTMLInputElement>('.task input')!;
    checkbox.click();
    expect(document.querySelector("#task-progress")!.textContent).toBe("1 / 1개 확인");
  } finally { dom.window.close(); }
});

it("keeps Unicode filenames within common filesystem byte limits", () => {
  const doc = exportFixture(); doc.title = "회의😀".repeat(100);
  const name = meetingHtml(doc).filename;
  expect(new TextEncoder().encode(name).length).toBeLessThan(255);
  expect(name).toMatch(/_회의요약\.html$/);
});
