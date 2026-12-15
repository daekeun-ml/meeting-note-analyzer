import { useState } from "react";
import type { NotesDocument } from "@meeting-notes/shared";
import { downloadMeeting, meetingHtml, meetingMarkdown, type MeetingMarkdownSection } from "../lib/meeting-export";
import { Button, Card, InlineError } from "./ui";

export function MeetingDownloads({ doc, title }: { doc: NotesDocument; title: string }) {
  const [error, setError] = useState<string>();
  function save(format: "html" | MeetingMarkdownSection) {
    setError(undefined);
    try {
      const current = { ...doc, title };
      downloadMeeting(format === "html" ? meetingHtml(current) : meetingMarkdown(current, format));
    } catch { setError("파일을 만들지 못했습니다. 새로고침 후 다시 시도해 주세요."); }
  }
  return <Card className="mt-4 p-4">
    <h2 className="text-sm font-semibold">회의 자료 다운로드</h2>
    <p className="mt-1 text-xs leading-relaxed text-ink-3">HTML은 인터넷 없이 검색하고 안건을 펼쳐볼 수 있습니다. 전사 요약에는 토픽별 요약과 시간 구간이 포함됩니다.</p>
    <div className="mt-3 flex flex-wrap gap-2">
      <Button size="sm" onClick={() => save("html")}>요약 HTML</Button>
      <Button size="sm" variant="secondary" onClick={() => save("all")}>전체 요약 MD</Button>
    </div>
    <div className="mt-2 flex flex-wrap gap-2">
      <Button size="sm" variant="ghost" onClick={() => save("agenda")}>안건 MD</Button>
      <Button size="sm" variant="ghost" onClick={() => save("followups")}>F/U MD</Button>
      <Button size="sm" variant="ghost" onClick={() => save("transcript-summary")}>전사 요약 MD</Button>
    </div>
    {error && <InlineError>{error}</InlineError>}
  </Card>;
}
