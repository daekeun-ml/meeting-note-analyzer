import { useState } from "react";
import type { NotesDocument, SlideBrief } from "@meeting-notes/shared";
import { meetingSlide } from "../lib/meeting-slide";

export function MeetingSummarySlide({ doc, title, brief }: { doc: NotesDocument; title: string; brief?: SlideBrief }) {
  const [zoomed, setZoomed] = useState(false);
  const slide = meetingSlide(doc, title, brief);
  if (!slide) return null;
  return <figure aria-label="회의 요약 슬라이드" className="mb-4">
    <div className="overflow-auto rounded-xl border border-line">
      <img src={slide.src} alt={slide.alt} width={slide.width} height={slide.height}
        className={zoomed ? "block h-auto max-w-none" : "block h-auto w-full"} />
    </div>
    <figcaption className="text-right">
      <button type="button" aria-pressed={zoomed} onClick={() => setZoomed(!zoomed)} className="tap px-2 py-2 text-xs text-accent">
        {zoomed ? "화면에 맞추기" : "슬라이드 크게 보기"}
      </button>
    </figcaption>
  </figure>;
}
