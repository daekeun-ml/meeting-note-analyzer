import type { SlideBrief } from "@meeting-notes/shared";
import { z } from "zod";

// Reject excerpts and multiline paragraphs. Renderers wrap accepted text in full.
function shortLine(max: number) {
  return z.string().trim().min(1).max(max).regex(/^[^\r\n]+$/u)
    .refine((line) => !line.includes("…") && !line.includes("..."), "Write a complete point");
}
export const slideBriefSchema: z.ZodType<SlideBrief> = z.object({
  takeaway: shortLine(140),
  comparison: z.object({
    heading: shortLine(48),
    columns: z.array(shortLine(36)).min(3).max(5),
    rows: z.array(z.array(shortLine(80).nullable()).min(3).max(5)).min(2).max(6),
  }).refine((table) => table.rows.every((row) => row.length === table.columns.length && row[0] !== null),
    "Every row must have one cell for each column").nullish().transform((table) => table ?? undefined),
  sections: z.array(z.object({
    heading: shortLine(48),
    bullets: z.array(shortLine(140)).min(1).max(5),
  })).min(1).max(6),
}).refine((slide) => slide.sections.reduce((count, s) => count + s.bullets.length, 0) <= 24, "At most 24 bullets");
