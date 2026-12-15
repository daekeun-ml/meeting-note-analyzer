// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { localSlideBrief, meetingSlide } from "../meeting-slide";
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

it("renders the authored bullets in full, preserving thresholds, names and deadlines", () => {
  const doc = exportFixture();
  const copy = { takeaway: "초기 사용량 측정 후 GPU 도입 검토", sections: [
    { heading: "운영 기준", bullets: ["차단율 5% 초과 시 원인 분석", "1.5GB 모델은 별도 검증"] },
    { heading: "실행", bullets: ["운영팀 · 금요일까지 수요 집계"] },
  ] };
  const slide = meetingSlide(doc, "변경된 제목", copy);
  expect(drawn).toEqual(["변경된 제목", copy.takeaway, "운영 기준", ...copy.sections[0]!.bullets, "실행", ...copy.sections[1]!.bullets]);
  expect(slide?.alt).toContain("금요일까지");
  expect(meetingSlide(doc, "변경된 제목", copy)).toBe(slide);
  expect(meetingSlide(doc, "다른 제목", copy)).not.toBe(slide);
});

it("does not crop any characters from a wrapped bullet or a long unbroken title", () => {
  const doc = exportFixture();
  const title = "긴제목".repeat(100);
  const bullet = "측정값이 5.5%를 넘는 경우에만 차단 원인을 조사하고 최종 승인 후 다음 단계로 진행";
  const copy = { takeaway: "검증 후 진행", sections: [{ heading: "조건", bullets: [bullet] }] };
  meetingSlide(doc, title, copy);
  expect(drawn.join("").replace(/\s/g, "")).toBe((title + copy.takeaway + "조건" + bullet).replace(/\s/g, ""));
  expect(drawn.join("")).not.toContain("…");
});

it("uses short source facts for older meetings, keeps decimal values and never cuts a long paragraph", () => {
  const doc = exportFixture();
  delete doc.brief;
  doc.summary.keyDiscussions = [{ title: "정확도", detail: "배경 설명 ".repeat(30) + "종료. 1.5% 미만에서만 진행한다." }];
  doc.summary.risksAndIssues = ["긴내용".repeat(200)];
  const copy = localSlideBrief(doc);
  const bullets = copy.sections.flatMap((s) => s.bullets);
  expect(bullets.some((b) => b.includes("1.5% 미만에서만 진행한다."))).toBe(true);
  expect(bullets).toContain("검증 보고서 작성 · 새 담당자 · 금요일");
  expect(bullets).not.toContain(doc.summary.risksAndIssues[0]);
  expect(bullets.every((b) => b.length <= 140 && !b.includes("…"))).toBe(true);
});

it("retains reference-sized content including all comparison cells, steps and owners", () => {
  const doc = exportFixture();
  const table = { heading: "세 가지 대안", columns: ["기준", "A", "B", "C"],
    rows: [["비용", "토큰", "시간", "고정"], ["책임", "공급자", "공동", "내부"], ["확장", "자동", "설정", null]] };
  const sections = ["제약", "검증 순서", "사용자 요구", "담당자별 작업"].map((heading) => ({
    heading, bullets: Array.from({ length: 4 }, (_, i) => heading + " " + (i + 1) + "의 조건과 상세 적용 범위를 확인"),
  }));
  const copy = { takeaway: "내부 업무 검증 후 도입", comparison: table, sections };
  const slide = meetingSlide(doc, doc.title, copy);
  const text = drawn.join("").replace(/\s/g, "");
  for (const item of [table.heading, ...table.columns, ...table.rows.flat(), ...sections.flatMap((s) => s.bullets)]) {
    expect(text).toContain((item ?? "미기록").replace(/\s/g, ""));
    expect(slide?.alt).toContain(item ?? "미기록");
  }
  expect(text).not.toContain("…");
});

it("also includes more than six distinct facts from detailed offline notes", () => {
  const doc = exportFixture();
  doc.summary.nextSteps = ["계측", "오류 분석", "내부 업무 검증", "단계적 확대"];
  doc.summary.risksAndIssues = ["장비 공급 대기", "예산 미정", "계약 조건 검토"];
  const copy = localSlideBrief(doc);
  expect(copy.sections.flatMap((s) => s.bullets).length).toBeGreaterThan(10);
  expect(copy.sections.find((s) => s.heading === "다음 단계")?.bullets).toEqual(doc.summary.nextSteps);
});
