import { beforeEach, expect, it, vi } from "vitest";
import { BedrockRuntimeClient } from "@aws-sdk/client-bedrock-runtime";

const backend = vi.hoisted(() => ({ getMeeting: vi.fn(), readJson: vi.fn(), put: vi.fn(), lock: vi.fn() }));
vi.mock("@meeting-notes/backend", async (original) => ({
  ...await original<typeof import("@meeting-notes/backend")>(), getMeeting: backend.getMeeting, readJson: backend.readJson,
  env: { dataBucket: "example-bucket" }, s3: { send: backend.put }, withDocumentLock: backend.lock,
}));
import { getMeetingSlideBrief } from "../src/routes/meeting-slide.js";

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
    { ...slide, sections: [{ heading: "결정", bullets: ["가".repeat(81)] }] },
    { ...slide, sections: Array.from({ length: 3 }, () => ({ heading: "주제", bullets: ["하나", "둘", "셋"] })) },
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
