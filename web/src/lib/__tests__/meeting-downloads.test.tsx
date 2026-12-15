// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MeetingDownloads } from "../../components/MeetingDownloads";
import { exportFixture } from "./meeting-export.fixture";

let root: Root, element: HTMLDivElement;
let downloads: string[];
const createUrl = vi.fn(); const revokeUrl = vi.fn();
beforeEach(() => {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers(); downloads = []; createUrl.mockReset().mockReturnValue("blob:test"); revokeUrl.mockReset();
  vi.stubGlobal("URL", Object.assign(class extends URL {}, { createObjectURL: createUrl, revokeObjectURL: revokeUrl }));
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { downloads.push(this.download); });
  element = document.createElement("div"); document.body.appendChild(element); root = createRoot(element);
});
afterEach(async () => {
  await act(async () => root.unmount()); element.remove(); vi.runOnlyPendingTimers(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals();
});

it("downloads each format with the latest title and releases blob URLs after consumption", async () => {
  await act(async () => root.render(<MeetingDownloads doc={exportFixture()} title="최신 회의 제목" />));
  expect(element.querySelectorAll("button")).toHaveLength(3);
  for (const label of ["요약 HTML", "회의록 MD", "전사 요약 MD"]) {
    await act(async () => [...element.querySelectorAll("button")].find((b) => b.textContent === label)!.click());
  }
  expect(downloads).toEqual(["최신 회의 제목_회의요약.html", "최신 회의 제목_회의록.md", "최신 회의 제목_전사요약.md"]);
  expect(createUrl.mock.calls[0]![0].type).toBe("text/html;charset=utf-8");
  expect(createUrl.mock.calls[1]![0].type).toBe("text/markdown;charset=utf-8");
  expect(element.querySelector("a[download]")).toBeNull();
  expect(revokeUrl).not.toHaveBeenCalled();
  vi.advanceTimersByTime(30000);
  expect(revokeUrl).toHaveBeenCalledTimes(3);
});

it("reports file generation failures and allows a retry", async () => {
  await act(async () => root.render(<MeetingDownloads doc={exportFixture()} title="회의" />));
  createUrl.mockImplementationOnce(() => { throw new Error("unavailable"); });
  await act(async () => element.querySelector("button")!.click());
  expect(element.textContent).toContain("파일을 만들지 못했습니다");
  await act(async () => element.querySelector("button")!.click());
  expect(element.textContent).not.toContain("파일을 만들지 못했습니다");
  expect(downloads).toEqual(["회의_회의요약.html"]);
});
