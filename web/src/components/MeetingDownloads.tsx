import { useState } from "react";
import type { NotesDocument, SlideBrief } from "@meeting-notes/shared";
import { downloadMeeting, meetingHtml, meetingMarkdown, type MeetingMarkdownSection } from "../lib/meeting-export";
import { meetingSlide } from "../lib/meeting-slide";
import { Button, Card, InlineError } from "./ui";

export function MeetingDownloads({ doc, title, brief, preparing }: { doc: NotesDocument; title: string; brief?: SlideBrief; preparing?: boolean }) {
  const [error, setError] = useState<string>();
  function save(format: "html" | MeetingMarkdownSection) {
    setError(undefined);
    try {
      const current = { ...doc, title };
      downloadMeeting(format === "html" ? meetingHtml(current, meetingSlide(doc, title, brief)) : meetingMarkdown(current, format));
    } catch { setError("파일을 만들지 못했습니다. 새로고침 후 다시 시도해 주세요."); }
  }
  return <Card className="mt-4 p-4">
    <h2 className="text-sm font-semibold">회의 자료 다운로드</h2>
    <p className="mt-1 text-xs leading-relaxed text-ink-3">HTML은 탭으로 나누어 볼 수 있습니다. 회의록 MD에는 전체 요약·안건·F/U를 묶고, 전사 요약 MD는 별도로 제공합니다.</p>
    <div className="mt-3 grid grid-cols-3 gap-1.5 sm:gap-2">
      <Button size="sm" className="min-w-0 whitespace-nowrap !px-1 !text-[11px] sm:!px-3 sm:!text-[13px]" loading={preparing} onClick={() => save("html")}>요약 HTML</Button>
      <Button size="sm" variant="secondary" className="min-w-0 whitespace-nowrap !px-1 !text-[11px] sm:!px-3 sm:!text-[13px]" onClick={() => save("meeting")}>회의록 MD</Button>
      <Button size="sm" variant="secondary" className="min-w-0 whitespace-nowrap !px-1 !text-[11px] sm:!px-3 sm:!text-[13px]" onClick={() => save("transcript-summary")}>전사 요약 MD</Button>
    </div>
    {error && <InlineError>{error}</InlineError>}
  </Card>;
}
