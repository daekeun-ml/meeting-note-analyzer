import type { NotesDocument, SlideBrief } from "@meeting-notes/shared";

const WIDTH = 1120;
const MARGIN = 42;
const FONT = 'system-ui, "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans CJK KR", sans-serif';
export interface MeetingSlide { src: string; alt: string; width: number; height: number }

// Already analyzed meetings can also be viewed offline. Prefer the reviewed, short
// mind-map facts; accept only whole statements from detailed sections as a fallback.
function shortFact(input?: string, allowSentences = false): string | undefined {
  if (!input) return;
  const value = input.trim().replace(/\s+/gu, " ");
  if (!value || /…|\.\.\./u.test(value)) return;
  if (Array.from(value).length <= 80) return value;
  if (allowSentences) return value.split(/(?<=[.!?。！？])\s+/u)
    .find((sentence) => sentence.length >= 6 && Array.from(sentence).length <= 65);
}

export function localSlideBrief(doc: NotesDocument): SlideBrief {
  const nodes = doc.mindmap?.nodes ?? [];
  const labels = (kind: string) => nodes.filter((node) => node.kind === kind).map((node) => node.label);
  const takeaway = shortFact(doc.brief?.headline) || shortFact(doc.summary.headline) || shortFact(doc.purpose) || shortFact(doc.summary.overview, true) || "";
  const seen = new Set([takeaway]);
  const sections: SlideBrief["sections"] = [];
  function section(heading: string, candidates: (string | undefined)[]) {
    const bullets: string[] = [];
    for (const candidate of candidates) {
      const fact = shortFact(candidate);
      if (!fact || seen.has(fact)) continue;
      seen.add(fact); bullets.push(fact);
      if (bullets.length === 2) break;
    }
    if (bullets.length) sections.push({ heading, bullets });
  }

  section("주요 논점", [...labels("decision"), ...doc.summary.keyDecisions, ...labels("topic"),
    ...doc.summary.keyDiscussions.map((d) => shortFact(d.detail, true) || d.title),
    ...doc.agenda.map((a) => a.title), doc.summary.overview]);
  section("제약·미결 사항", [...labels("risk"), ...labels("question"), ...doc.summary.risksAndIssues,
    ...doc.agenda.flatMap((a) => a.openQuestions ?? [])]);
  const actions = doc.followUps.map((f) => {
    const speaker = doc.speakers.find((s) => s.id === f.ownerSpeakerId);
    const owner = speaker?.reviewRequired && !speaker.nameConfirmedByUser ? speaker.id : speaker?.label || f.ownerName;
    const task = shortFact(f.title);
    if (!task) return nodes.find((n) => n.kind === "followup" && n.ref === f.id)?.label;
    return [task, owner, f.dueHint].filter(Boolean).join(" · ");
  });
  section("다음 행동", [...actions, ...labels("followup"), ...doc.summary.nextSteps]);
  return { takeaway, sections };
}

// Measure and paint with identical fonts. No line limit: text selected for the slide
// is always drawn in full, even if font fallback or a long identifier needs another line.
function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.trim().split(/\s+/u)) {
    const next = line ? line + " " + word : word;
    if (ctx.measureText(next).width <= maxWidth) { line = next; continue; }
    if (line) lines.push(line);
    line = "";
    for (const char of word) {
      if (line && ctx.measureText(line + char).width > maxWidth) { lines.push(line); line = ""; }
      line += char;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function compose(title: string, brief: SlideBrief, ctx: CanvasRenderingContext2D) {
  const paint: Array<() => void> = [];
  const width = WIDTH - 2 * MARGIN;
  function rect(x: number, y: number, w: number, h: number, color: string) {
    paint.push(() => { ctx.fillStyle = color; ctx.fillRect(x, y, w, h); });
  }
  function write(value: string, x: number, y: number, w: number, size: number, weight: number, color: string) {
    const font = weight + " " + size + "px " + FONT;
    ctx.font = font;
    const lines = wrap(ctx, value, w);
    const leading = Math.ceil(size * 1.48);
    paint.push(() => {
      ctx.font = font; ctx.fillStyle = color; ctx.textBaseline = "middle";
      lines.forEach((line, i) => ctx.fillText(line, x, y + (i + 0.5) * leading));
    });
    return y + lines.length * leading;
  }

  rect(MARGIN, 32, 44, 4, "#146451");
  let y = write(title || "회의 요약", MARGIN, 49, width, 19, 600, "#46605a") + 11;
  if (brief.takeaway) y = write(brief.takeaway, MARGIN, y, width, 34, 720, "#112f29") + 12;
  for (const section of brief.sections) {
    y += 15;
    rect(MARGIN, y, width, 1, "#bbcfc6");
    y += 16;
    const labelEnd = write(section.heading, MARGIN, y, 208, 22, 700, "#146451");
    const bulletX = MARGIN + 232;
    for (const bullet of section.bullets) {
      rect(bulletX, y + 13, 7, 7, "#398875");
      y = write(bullet, bulletX + 22, y, width - 254, 23, 500, "#192b29") + 6;
    }
    y = Math.max(labelEnd, y);
  }
  return { height: Math.ceil(y + 32), paint };
}

const cache = new WeakMap<NotesDocument, { title: string; brief?: SlideBrief; slide: MeetingSlide }>();

export function meetingSlide(doc: NotesDocument, title = doc.title, brief?: SlideBrief): MeetingSlide | undefined {
  const cached = cache.get(doc);
  if (cached && cached.title === title && cached.brief === brief) return cached.slide;
  if (typeof CanvasRenderingContext2D === "undefined") return undefined;
  const canvas = document.createElement("canvas");
  try {
    const ctx = canvas.getContext("2d");
    if (!ctx) return undefined;
    const copy = brief ?? localSlideBrief(doc);
    const drawing = compose(title, copy, ctx);
    canvas.width = WIDTH * 2; canvas.height = drawing.height * 2;
    ctx.scale(2, 2); ctx.fillStyle = "#f9fbf7"; ctx.fillRect(0, 0, WIDTH, drawing.height);
    for (const draw of drawing.paint) draw();
    const src = canvas.toDataURL("image/png");
    if (!src.startsWith("data:image/png;base64,")) return undefined;
    const alt = [title, copy.takeaway, ...copy.sections.flatMap((s) => [s.heading, ...s.bullets])].filter(Boolean).join(" · ");
    const slide = { src, width: WIDTH, height: drawing.height, alt };
    cache.set(doc, { title, brief, slide });
    return slide;
  } catch (error) {
    if (error instanceof DOMException) return undefined;
    throw error;
  } finally {
    canvas.width = canvas.height = 0;
  }
}
