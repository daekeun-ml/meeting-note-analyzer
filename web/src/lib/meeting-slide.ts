import type { NotesDocument, SlideBrief } from "@meeting-notes/shared";

const MARGIN = 28;
const FONT = 'system-ui, "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans CJK KR", sans-serif';
const comparisonColors = { paper: "#eef4fa", ink: "#254e71" };
const topicColors = [
  { paper: "#fcf0eb", ink: "#803e31" },
  { paper: "#eaf4ef", ink: "#265947" },
  { paper: "#f2eef8", ink: "#604677" },
  { paper: "#faf3de", ink: "#71551d" },
  { paper: "#e9f4f5", ink: "#295b65" },
  { paper: "#f7edf1", ink: "#754158" },
];
export interface MeetingSlide { src: string; alt: string; width: number; height: number }

// Already analyzed meetings can also be viewed offline. Prefer the reviewed, short
// mind-map facts; accept only whole statements from detailed sections as a fallback.
function shortFact(input?: string, allowSentences = false): string | undefined {
  if (!input) return;
  const value = input.trim().replace(/\s+/gu, " ");
  if (!value || /…|\.\.\./u.test(value)) return;
  if (Array.from(value).length <= 140) return value;
  if (allowSentences) return value.split(/(?<=[.!?。！？])\s+/u)
    .find((sentence) => sentence.length >= 6 && Array.from(sentence).length <= 120);
}

export function localSlideBrief(doc: NotesDocument): SlideBrief {
  const nodes = doc.mindmap?.nodes ?? [];
  const labels = (kind: string) => nodes.filter((node) => node.kind === kind).map((node) => node.label);
  const takeaway = shortFact(doc.brief?.headline) || shortFact(doc.summary.headline) || shortFact(doc.purpose) || shortFact(doc.summary.overview, true) || "";
  const seen = new Set([takeaway]);
  const sections: SlideBrief["sections"] = [];
  function section(heading: string, candidates: (string | undefined)[], limit: number) {
    const bullets: string[] = [];
    for (const candidate of candidates) {
      const fact = shortFact(candidate);
      if (!fact || seen.has(fact)) continue;
      seen.add(fact);
      bullets.push(fact);
      if (bullets.length === limit) break;
    }
    if (bullets.length) sections.push({ heading, bullets });
  }
  const discussions = doc.summary.keyDiscussions.map((d) => {
    const detail = shortFact(d.detail, true);
    if (!detail) return d.title;
    return shortFact(d.title + " · " + detail) || detail;
  });
  section("핵심 논의", [...discussions, ...doc.agenda.flatMap((a) => a.discussionPoints ?? []),
    ...(doc.notes?.sections ?? []).flatMap((s) => s.bullets), ...labels("topic"),
    ...doc.agenda.map((a) => a.title), shortFact(doc.summary.overview, true)], 4);
  section("결정과 판단 근거", [...doc.summary.keyDecisions,
    ...(doc.brief?.decisions ?? []).filter((d) => d.rationaleStatus === "supported").map((d) => shortFact(d.process, true)),
    ...labels("decision")], 4);
  section("제약·미결 사항", [...doc.summary.risksAndIssues, ...doc.agenda.flatMap((a) => a.openQuestions ?? []),
    ...labels("risk"), ...labels("question")], 5);
  section("다음 단계", [...doc.summary.nextSteps, ...labels("note")], 5);
  const actions = doc.followUps.map((f) => {
    const speaker = doc.speakers.find((s) => s.id === f.ownerSpeakerId);
    const owner = speaker?.reviewRequired && !speaker.nameConfirmedByUser ? speaker.id : speaker?.label || f.ownerName;
    const task = shortFact(f.title);
    if (!task) return nodes.find((n) => n.kind === "followup" && n.ref === f.id)?.label;
    return [task, owner, f.dueHint].filter(Boolean).join(" · ");
  });
  section("담당자별 후속 조치", [...actions, ...labels("followup")], 5);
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
  const bulletCount = brief.sections.reduce((count, section) => count + section.bullets.length, 0);
  const canvasWidth = brief.comparison || bulletCount >= 10 ? 1400 : 1120;
  const width = canvasWidth - 2 * MARGIN;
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

  const gutter = 18;
  const padding = 16;

  // Measure every panel, including wrapped table cells, before painting its background.
  function panel(x: number, top: number, w: number, heading: string, colors: typeof comparisonColors,
      contents: (left: number, y: number, inner: number) => number) {
    const bounds = { height: 0 };
    paint.push(() => {
      ctx.fillStyle = colors.paper;
      ctx.fillRect(x, top, w, bounds.height);
    });
    const left = x + padding;
    const inner = w - padding * 2;
    const bodyTop = write(heading, left, top + padding, inner, 21, 700, colors.ink) + 7;
    bounds.height = contents(left, bodyTop, inner) - top + padding;
    return bounds;
  }

  function bulletPanel(section: SlideBrief["sections"][number], index: number, x: number, y: number, w: number) {
    const colors = topicColors[index % topicColors.length]!;
    return panel(x, y, w, section.heading, colors, (left, cursor, inner) => {
      for (const bullet of section.bullets) {
        const centerY = cursor + 13;
        paint.push(() => {
          ctx.beginPath();
          ctx.arc(left + 3, centerY, 2.5, 0, 2 * Math.PI);
          ctx.fillStyle = colors.ink;
          ctx.fill();
        });
        cursor = write(bullet, left + 15, cursor, inner - 15, 17, 500, "#192b29") + 7;
      }
      return cursor - 7;
    });
  }

  function tablePanel(table: NonNullable<SlideBrief["comparison"]>, x: number, top: number, w: number) {
    return panel(x, top, w, table.heading, comparisonColors, (left, cursor, inner) => {
      const widths = table.columns.map(() => inner / table.columns.length);
      for (const [i, row] of [table.columns, ...table.rows].entries()) {
        let cellX = left;
        const rowTop = cursor;
        let rowEnd = cursor;
        if (i % 2 === 1) {
          paint.push(() => {
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(left, rowTop, inner, rowEnd - rowTop + 6);
          });
        }
        for (const [j, cell] of row.entries()) {
          const cellWidth = widths[j]!;
          rowEnd = Math.max(rowEnd, write(cell ?? "미기록", cellX + 3, cursor + 4, cellWidth - 8,
            15, i === 0 || j === 0 ? 700 : 450, i === 0 ? comparisonColors.ink : "#192b29"));
          cellX += cellWidth;
        }
        cursor = rowEnd + 9;
      }
      return cursor;
    });
  }

  let y = write(title || "회의 요약", MARGIN, 25, width, 31, 720, "#172b3a") + 7;
  if (brief.takeaway) y = write(brief.takeaway, MARGIN, y, width, 22, 600, "#394b57") + 10;
  y += 10;
  if (!brief.comparison && brief.sections.length <= 1) {
    if (brief.sections[0]) y += bulletPanel(brief.sections[0], 0, MARGIN, y, width).height;
    return { width: canvasWidth, height: Math.ceil(y + MARGIN), paint };
  }
  const wideTable = brief.comparison && brief.comparison.columns.length > 4;
  if (wideTable && brief.comparison) y += tablePanel(brief.comparison, MARGIN, y, width).height + gutter;
  const leftWidth = Math.floor((width - gutter) * (brief.comparison && !wideTable ? 0.55 : 0.5));
  const left = { x: MARGIN, y, width: leftWidth };
  const right = { x: MARGIN + leftWidth + gutter, y, width: width - leftWidth - gutter };
  if (brief.comparison && !wideTable) {
    left.y += tablePanel(brief.comparison, MARGIN, y, leftWidth).height + gutter;
  }
  // Let a short topic finish early rather than reserving an empty half-row next to a long one.
  for (const [index, section] of brief.sections.entries()) {
    const column = left.y <= right.y ? left : right;
    column.y += bulletPanel(section, index, column.x, column.y, column.width).height + gutter;
  }
  return { width: canvasWidth, height: Math.ceil(Math.max(left.y, right.y) - gutter + MARGIN), paint };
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
    canvas.width = drawing.width * 2; canvas.height = drawing.height * 2;
    ctx.scale(2, 2); ctx.fillStyle = "#fcfbf8"; ctx.fillRect(0, 0, drawing.width, drawing.height);
    for (const draw of drawing.paint) draw();
    const src = canvas.toDataURL("image/png");
    if (!src.startsWith("data:image/png;base64,")) return undefined;
    const tableText = copy.comparison ? [copy.comparison.heading, ...copy.comparison.columns, ...copy.comparison.rows.flat().map((cell) => cell ?? "미기록")] : [];
    const alt = [title, copy.takeaway, ...tableText, ...copy.sections.flatMap((s) => [s.heading, ...s.bullets])].filter(Boolean).join(" · ");
    const slide = { src, width: drawing.width, height: drawing.height, alt };
    cache.set(doc, { title, brief, slide });
    return slide;
  } catch (error) {
    if (error instanceof DOMException) return undefined;
    throw error;
  } finally {
    canvas.width = canvas.height = 0;
  }
}
