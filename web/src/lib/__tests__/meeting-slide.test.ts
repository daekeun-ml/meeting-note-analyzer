// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { meetingSlide } from "../meeting-slide";
import { exportFixture } from "./meeting-export.fixture";

const drawn: string[] = [];
beforeEach(() => {
  drawn.length = 0;
  vi.stubGlobal("CanvasRenderingContext2D", class {});
  const canvasContext = {
    beginPath() {}, roundRect() {}, fill() {}, stroke() {}, scale() {}, fillRect() {},
    measureText: (text: string) => ({ width: Array.from(text).length * 10 }),
    fillText: (text: string) => { drawn.push(text); },
  };
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(canvasContext as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/png;base64,AA==");
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it("uses current meeting content, verified display names and only recorded quotes", () => {
  const doc = exportFixture();
  const slide = meetingSlide(doc, "변경된 회의 제목");
  expect(drawn).toEqual(expect.arrayContaining([
    "변경된 회의 제목", doc.summary.headline, doc.summary.risksAndIssues[0], "새 담당자",
    "검증 보고서 작성 · 금요일", "검증 일정을 먼저 정해야 합니다.", "— 화자 2 (이름 검토 필요)",
  ]));
  expect(drawn).not.toContain("이전 이름");
  expect(drawn).not.toContain("근거 없는 추측");
  expect(HTMLCanvasElement.prototype.toDataURL).toHaveBeenCalledWith("image/png");
  expect(meetingSlide(doc, "변경된 회의 제목")).toBe(slide);
  expect(meetingSlide(doc, "다른 제목")?.alt).toContain("다른 제목");
});

it("renders older summaries with the available overview and omits missing sections", () => {
  const doc = exportFixture();
  delete doc.brief;
  doc.agenda = []; doc.followUps = [];
  Object.assign(doc.summary, { keyDiscussions: [], keyDecisions: [], nextSteps: [], risksAndIssues: [] });
  expect(meetingSlide(doc)?.height).toBeGreaterThan(0);
  expect(drawn).toContain("회의 개요");
  expect(drawn).toContain(doc.summary.overview);
  expect(drawn).not.toContain("근거 발언");
  expect(drawn).not.toContain("담당자별 후속 조치");
});

it("fits long labels and indicates when only part of a larger meeting is shown", () => {
  const doc = exportFixture();
  doc.summary.keyDiscussions = Array.from({ length: 11 }, (_, i) => ({ title: "안건" + i, detail: "긴내용".repeat(200) }));
  doc.followUps = Array.from({ length: 9 }, (_, i) => ({ ...doc.followUps[0]!, ownerSpeakerId: "S" + i }));
  const slide = meetingSlide(doc, "긴제목".repeat(150));
  expect(slide?.height).toBeLessThan(1600);
  expect(drawn).toContain("4 / 11건");
  expect(drawn).toContain("3 / 9명");
  expect(drawn.some((line) => line.endsWith("…"))).toBe(true);
});
