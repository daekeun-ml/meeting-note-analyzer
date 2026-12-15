import type { SlideBrief } from "@meeting-notes/shared";
import { z } from "zod";

// Reject excerpts and multiline paragraphs. Renderers wrap accepted text in full.
function shortLine(max: number) {
  return z.string().trim().min(1).max(max).regex(/^[^\r\n]+$/u)
    .refine((line) => !line.includes("…") && !line.includes("..."), "Write a complete point");
}
export const slideBriefSchema: z.ZodType<SlideBrief> = z.object({
  takeaway: shortLine(80),
  sections: z.array(z.object({
    heading: shortLine(32),
    bullets: z.array(shortLine(80)).min(1).max(3),
  })).min(1).max(3),
}).refine((slide) => slide.sections.reduce((count, s) => count + s.bullets.length, 0) <= 6, "At most six bullets");
