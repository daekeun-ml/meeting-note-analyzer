import { beforeEach, expect, it, vi } from "vitest";
import { BedrockRuntimeClient } from "@aws-sdk/client-bedrock-runtime";

const backend = vi.hoisted(() => ({ getMeeting: vi.fn(), readJson: vi.fn(), put: vi.fn(), lock: vi.fn() }));
vi.mock("@meeting-notes/backend", async (original) => ({
  ...await original<typeof import("@meeting-notes/backend")>(), getMeeting: backend.getMeeting, readJson: backend.readJson,
  env: { dataBucket: "example-bucket" }, s3: { send: backend.put }, withDocumentLock: backend.lock,
}));
import { generateSlideBrief, getMeetingSlideBrief } from "../src/routes/meeting-slide.js";

const record = { owner: "owner", status: "COMPLETED", meetingId: "m1", title: "회의", notesKey: "results/m1/document.json" };
const doc = { meetingId: "m1", outputLanguage: "ko", speakers: [], agenda: [], followUps: [],
  summary: { headline: "보류", overview: "자료 확보 후 검토", keyDecisions: ["검토 보류"], keyDiscussions: [], risksAndIssues: [], nextSteps: [] } };
const slide = { takeaway: "자료 확보 후 검토", sections: [{ heading: "결정", bullets: ["검토 보류"] }] };
const model = vi.spyOn(BedrockRuntimeClient.prototype, "send");
let sidecar: { digest: string; slide: unknown } | null;
function toolResponse(input: unknown) {
  return { output: { message: { content: [{ toolUse: { name: "write_slide", input } }] } } } as never;
}
beforeEach(() => {
  vi.resetAllMocks(); vi.stubEnv("SLIDE_MODEL_ID", "model"); sidecar = null;
  backend.getMeeting.mockResolvedValue(record);
  backend.lock.mockImplementation((_id, op) => op());
  backend.readJson.mockImplementation((key) => key === record.notesKey ? doc : sidecar);
  backend.put.mockImplementation((c) => { sidecar = JSON.parse(c.input.Body); return {}; });
  model.mockResolvedValue(toolResponse(slide));
});

it("checks ownership before reading cached or source data", async () => {
  await expect(getMeetingSlideBrief({ sub: "other" }, "m1")).rejects.toMatchObject({ status: 404 });
  expect(backend.readJson).not.toHaveBeenCalled(); expect(model).not.toHaveBeenCalled();
});

it("generates once per source, returns cached copy without a write lock, regenerates after an edit", async () => {
  for (let n = 0; n < 2; n++) expect(await getMeetingSlideBrief({ sub: "owner" }, "m1")).toEqual(slide);
  expect(model).toHaveBeenCalledTimes(1); expect(backend.lock).toHaveBeenCalledTimes(1);
  expect(backend.put.mock.calls[0]![0].input.Key).toBe("results/m1/slide-brief.json");
  backend.getMeeting.mockResolvedValue({ ...record, title: "새 제목" });
  await getMeetingSlideBrief({ sub: "owner" }, "m1");
  expect(model).toHaveBeenCalledTimes(2);
});

it("does not write verbose or cut-off model output into the cache", async () => {
  for (const invalid of [
    { ...slide, takeaway: "마무리 전…" },
    { ...slide, comparison: { heading: "운영", columns: ["기준", "A", "B"], rows: [["비용", "고정", "변동"], ["책임", "팀"]] } },
    { ...slide, sections: [{ heading: "결정", bullets: ["가".repeat(141)] }] },
    { ...slide, sections: Array.from({ length: 6 }, () => ({ heading: "주제", bullets: ["하나", "둘", "셋", "넷", "다섯"] })) },
  ]) {
    model.mockResolvedValueOnce(toolResponse(invalid)).mockResolvedValueOnce(toolResponse(invalid));
    await expect(getMeetingSlideBrief({ sub: "owner" }, "m1")).rejects.toMatchObject({ code: "slide_unavailable" });
  }
  expect(backend.put).not.toHaveBeenCalled();
});

it("accepts a successful rewrite without truncating an invalid first draft", async () => {
  model.mockResolvedValueOnce(toolResponse({ ...slide, takeaway: "작성 중…" }));
  expect(await getMeetingSlideBrief({ sub: "owner" }, "m1")).toEqual(slide);
  expect(model).toHaveBeenCalledTimes(2);
  expect(backend.put).toHaveBeenCalledTimes(1);
});

it("rechecks ownership and publication state inside the lock before generating", async () => {
  backend.lock.mockImplementationOnce((_id, op) => { backend.getMeeting.mockResolvedValue(null); return op(); });
  await expect(getMeetingSlideBrief({ sub: "owner" }, "m1")).rejects.toMatchObject({ status: 404 });
  expect(model).not.toHaveBeenCalled();
});

it("rewrites a thin draft for a detailed meeting, retaining the comparison and all grounded sections", async () => {
  const comparison = { heading: "운영 방식", columns: ["기준", "직접 운영", "관리형"],
    rows: [["과금", "고정", "사용량 기준"], ["관리", "내부 운영", "공급자 운영"], ["제어", "직접 변경", "API 설정"]] };
  const sections = [
    { heading: "검증", bullets: ["사용량 계측", "오류율 검증", "검증 후 확대", "초과 시 보류"] },
    { heading: "할 일", bullets: ["운영팀 · 예산 산정", "개발팀 · 오류 분석", "지원팀 · 공지"] },
  ];
  const rich = { takeaway: "검증 결과에 따라 운영 방식 선택", comparison, sections };
  model.mockResolvedValueOnce(toolResponse(slide)).mockResolvedValueOnce(toolResponse(rich));
  const agenda = [{ title: "대안 검토", points: Array.from({ length: 16 }, (_, i) => `대안 ${i}의 비용, 운영 책임, 적용 범위에 관해 구체적인 제약과 검증 기준을 기록했다.`) }];
  const result = await generateSlideBrief(JSON.stringify({ agenda }), "model");
  expect(result).toEqual(rich);
  expect(model).toHaveBeenCalledTimes(2);
});

it("retries a fabricated time range without removing supported deadlines from a short meeting", async () => {
  const source = JSON.stringify({ decisions: ["1주간 테스트 후 검토", "계약 기간 3년"] });
  const valid = { ...slide, comparison: null, sections: [{ heading: "일정", bullets: ["1주간 테스트 후 검토"] }] };
  model.mockResolvedValueOnce(toolResponse({ ...valid, takeaway: "1~3주간 테스트 예정" }))
    .mockResolvedValueOnce(toolResponse(valid));
  const result = await generateSlideBrief(source, "model");
  expect(result.sections[0]!.bullets).toEqual(["1주간 테스트 후 검토"]);
  expect(result.comparison).toBeUndefined();
  expect(model).toHaveBeenCalledTimes(2);
});

it("keeps recorded stage order, owners and deadlines in a detailed briefing", async () => {
  const next = ["1단계: 사용량 계측", "2단계: 검증 후 확대 여부 결정"];
  const actions = [{ owner: "운영팀", task: "계측 결과 공유", due: "다음 주" }];
  const agenda = [{ points: Array.from({ length: 16 }, (_, i) => `대안 ${i}의 운영 책임과 비용을 확인하고 성능 제약과 장기 계약을 함께 검토했다.`) }];
  const draft = { takeaway: "실측 후 결정", sections: [
    { heading: "비용", bullets: ["과금 기준", "운영 단가", "계약 기간", "도입 예산"] },
    { heading: "운영", bullets: ["권한 분리", "운영 책임", "품질 기준"] },
  ] };
  model.mockResolvedValue(toolResponse(draft));
  const result = await generateSlideBrief(JSON.stringify({ language: "ko", next, actions, agenda }), "model");
  expect(result.sections.slice(-2)).toEqual([
    { heading: "도입·검증 단계", bullets: next },
    { heading: "담당자별 할 일", bullets: ["운영팀 · 계측 결과 공유 · 다음 주"] },
  ]);
  expect(model).toHaveBeenCalledOnce();
});
