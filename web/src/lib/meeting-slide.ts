import type { NotesDocument } from "@meeting-notes/shared";

const WIDTH = 1120;
const MARGIN = 20;
const GAP = 14;
const FONT = 'system-ui, "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans CJK KR", sans-serif';
const palettes = {
  discussion: { fill: "#eaf4fc", stroke: "#bad1e1", accent: "#275f85" },
  risk: { fill: "#fdf0ed", stroke: "#e4c8c3", accent: "#854935" },
  plan: { fill: "#edf6eb", stroke: "#c3d7bf", accent: "#366640" },
  quote: { fill: "#e5f6f5", stroke: "#b8d9d7", accent: "#216568" },
};
type Kind = keyof typeof palettes;
interface Entry { label: string; body: string }
interface Panel { kind: Kind; heading: string; entries: Entry[]; total: number }
interface TaskGroup { owner: string; tasks: string[] }
export interface MeetingSlide { src: string; alt: string; width: number; height: number }

function person(doc: NotesDocument, id?: string, fallback?: string) {
  const speaker = id ? doc.speakers.find((s) => s.id === id) : undefined;
  const name = speaker?.label || fallback || id || "담당 미정";
  return speaker?.reviewRequired && !speaker.nameConfirmedByUser ? name + " (이름 검토 필요)" : name;
}

function slideContent(doc: NotesDocument) {
  const { summary, agenda, brief } = doc;
  let discussions = summary.keyDiscussions.map((item) => ({ label: item.title, body: item.detail }));
  if (!discussions.length) {
    discussions = agenda.map((item) => ({ label: item.title, body: item.discussionPoints?.[0] || item.background || "" }));
  }
  const risks = summary.risksAndIssues.map((body) => ({ label: "리스크", body }));
  const questions = agenda.flatMap((item) => (item.openQuestions ?? []).map((body) => ({ label: "미결 사항", body })));
  const decisions = summary.keyDecisions.map((body) => ({ label: "결정", body }));
  const steps = summary.nextSteps.map((body) => ({ label: "다음 단계", body }));
  const quotes = new Map<string, Entry>();
  for (const item of brief?.decisions.flatMap((d) => d.evidence ?? []) ?? []) {
    if (item.text && !quotes.has(item.segmentId)) {
      quotes.set(item.segmentId, { label: person(doc, item.speaker), body: item.text });
    }
  }
  const panels: Panel[] = [];
  if (discussions.length) panels.push({ kind: "discussion", heading: "핵심 논의", entries: discussions.slice(0, 4), total: discussions.length });
  else if (summary.overview) panels.push({ kind: "discussion", heading: "회의 개요", entries: [{ label: "", body: summary.overview }], total: 1 });
  if (risks.length || questions.length) {
    const entries = [...risks.slice(0, questions.length ? 2 : 3), ...questions].slice(0, 3);
    const heading = risks.length && questions.length ? "리스크와 미결 사항" : risks.length ? "리스크와 이슈" : "미결 사항";
    panels.push({ kind: "risk", heading, entries, total: risks.length + questions.length });
  }
  if (decisions.length || steps.length) {
    const selected = decisions.slice(0, steps.length ? Math.max(2, 4 - steps.length) : 4);
    const heading = decisions.length && steps.length ? "결정과 다음 단계" : decisions.length ? "결정 사항" : "다음 단계";
    panels.push({ kind: "plan", heading, entries: [...selected, ...steps].slice(0, 4), total: decisions.length + steps.length });
  }
  if (quotes.size) panels.push({ kind: "quote", heading: "근거 발언", entries: [...quotes.values()].slice(0, 2), total: quotes.size });

  const owners = new Map<string, TaskGroup>();
  for (const action of doc.followUps) {
    const owner = person(doc, action.ownerSpeakerId, action.ownerName);
    const key = action.ownerSpeakerId || owner;
    const task = action.dueHint ? action.title + " · " + action.dueHint : action.title;
    const group = owners.get(key);
    if (group) group.tasks.push(task);
    else owners.set(key, { owner, tasks: [task] });
  }
  return { panels, groups: [...owners.values()] };
}

// Measure with the same installed font that paints the PNG. Break Korean text
// and long identifiers even when there is no whitespace, leaving visible ellipses.
function wrap(ctx: CanvasRenderingContext2D, value: string, width: number, limit: number) {
  const words = value.trim().replace(/\s+/gu, " ").split(" ");
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? line + " " + word : word;
    if (ctx.measureText(candidate).width <= width) { line = candidate; continue; }
    if (line) { lines.push(line); line = ""; }
    if (lines.length >= limit) break;
    for (const char of word) {
      if (line && ctx.measureText(line + char).width > width) {
        lines.push(line); line = "";
        if (lines.length >= limit) break;
      }
      line += char;
    }
    if (lines.length >= limit) break;
  }
  if (lines.length < limit) {
    if (line) lines.push(line);
  } else {
    const last = Array.from(lines.pop()!);
    while (last.length && ctx.measureText(last.join("") + "…").width > width) last.pop();
    lines.push(last.join("").trimEnd() + "…");
  }
  return lines;
}

/** Lay out text once; defer painting until the final height of each pair of panels is known. */
function compose(doc: NotesDocument, title: string, ctx: CanvasRenderingContext2D) {
  const paint: Array<() => void> = [];
  function box(x: number, y: number, width: number, height: number, fill: string, stroke?: string, radius = 8) {
    const bounds = { height };
    paint.push(() => {
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x, y, width, bounds.height, radius);
      else ctx.rect(x, y, width, bounds.height);
      ctx.fillStyle = fill; ctx.fill();
      if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1; ctx.stroke(); }
    });
    return bounds;
  }
  function write(value: string, x: number, y: number, width: number, size: number, weight = 400,
                 limit = 2, color = "#223342") {
    const font = weight + " " + size + "px " + FONT;
    ctx.font = font;
    const lines = wrap(ctx, value, width, limit);
    const leading = Math.ceil(size * 1.46);
    paint.push(() => {
      ctx.font = font; ctx.fillStyle = color; ctx.textBaseline = "middle";
      lines.forEach((line, i) => ctx.fillText(line, x, y + (i + 0.5) * leading));
    });
    return y + lines.length * leading;
  }

  function panel(card: Panel, x: number, y: number, width: number) {
    const theme = palettes[card.kind];
    const frame = box(x, y, width, 0, theme.fill, theme.stroke);
    const left = x + 18;
    const inner = width - 36;
    const omitted = card.total > card.entries.length;
    let cursor = write(card.heading, left, y + 14, inner - (omitted ? 90 : 0), 21, 700, 1, "#132632") + 9;
    if (omitted) write(`${card.entries.length} / ${card.total}건`, x + width - 88, y + 20, 76, 13, 600, 1, theme.accent);
    const side = Math.floor(inner * .29);
    if (card.kind === "discussion" && card.entries.some((entry) => entry.label)) {
      write("주제", left, cursor, side - 12, 13, 650, 1, theme.accent);
      cursor = write("논의 요점", left + side, cursor, inner - side, 13, 650, 1, theme.accent) + 6;
    }
    for (const [index, item] of card.entries.entries()) {
      if (card.kind === "discussion") {
        box(left, cursor, inner, 1, theme.stroke, undefined, 0);
        cursor += 9;
        if (item.label) {
          const labelEnd = write(item.label, left, cursor, side - 12, 16, 650, 3, theme.accent);
          cursor = Math.max(labelEnd, write(item.body, left + side, cursor, inner - side, 16, 400, 3));
        } else cursor = write(item.body, left, cursor, inner, 17, 400, 4);
      } else if (card.kind === "plan") {
        box(left, cursor + 2, 24, 24, "#c5e3c4", undefined, 12);
        write(String(index + 1), left + 7, cursor + 2, 18, 15, 700, 1, theme.accent);
        const end = write(item.label, left + 34, cursor, inner - 34, 13, 700, 1, theme.accent);
        cursor = write(item.body, left + 34, end + 2, inner - 34, 16, 500, 3);
      } else if (card.kind === "risk") {
        const inset = box(left, cursor, inner, 0, "#fff9f7", "#ecd7d2", 5);
        const start = cursor;
        cursor = write(item.label, left + 11, cursor + 8, inner - 22, 13, 700, 1, theme.accent);
        cursor = write(item.body, left + 11, cursor + 2, inner - 22, 16, 500, 3) + 9;
        inset.height = cursor - start;
      } else {
        const start = cursor;
        cursor = write(item.body, left + 14, cursor, inner - 14, 17, 550, 4);
        cursor = write("— " + item.label, left + 14, cursor + 6, inner - 14, 14, 600, 2, theme.accent);
        box(left, start + 2, 3, cursor - start - 2, "#79b9bf", undefined, 1);
      }
      cursor += 10;
    }
    frame.height = cursor - y + 7;
    return frame;
  }

  const width = WIDTH - 2 * MARGIN;
  const type = (doc.meetingType || "회의 요약").trim();
  ctx.font = "650 14px " + FONT;
  const pillWidth = Math.min(width, Math.ceil(ctx.measureText(type).width) + 26);
  box(MARGIN, MARGIN, pillWidth, 29, "#d9ebf8", undefined, 15);
  write(type, MARGIN + 13, MARGIN + 4, pillWidth - 24, 14, 650, 1, "#244a65");
  let y = write(title || "회의 요약", MARGIN, MARGIN + 42, width, 34, 750, 2, "#102331") + 4;
  y = write(doc.summary.headline || doc.brief?.headline || doc.purpose || "", MARGIN, y, width, 21, 550, 2) + 18;

  const { panels, groups } = slideContent(doc);
  for (let index = 0; index < panels.length; index += 2) {
    const first = panels[index]!;
    const second = panels[index + 1];
    const leftWidth = second ? Math.floor((width - GAP) * .57) : width;
    const left = panel(first, MARGIN, y, leftWidth);
    if (second) {
      const right = panel(second, MARGIN + leftWidth + GAP, y, width - leftWidth - GAP);
      left.height = right.height = Math.max(left.height, right.height);
    }
    y += left.height + GAP;
  }
  if (groups.length) {
    const frame = box(MARGIN, y, width, 0, "#f2f3f2", "#cfd4d2");
    const top = write("담당자별 후속 조치", MARGIN + 18, y + 12, width - 36, 21, 700, 1) + 10;
    const visible = groups.slice(0, 3);
    if (groups.length > visible.length) write(`${visible.length} / ${groups.length}명`, WIDTH - MARGIN - 88, y + 18, 76, 13, 600, 1);
    const count = visible.length;
    const w = (width - 36 - (count - 1) * GAP) / count;
    const tiles = visible.map((group, i) => {
      const x = MARGIN + 18 + i * (w + GAP);
      const tile = box(x, top, w, 0, "#ffffff", "#dce1de", 5);
      let cursor = write(group.owner, x + 14, top + 10, w - 28, 17, 700, 1, "#275f85");
      for (const task of group.tasks.slice(0, 2)) {
        cursor = write(task, x + 14, cursor + 5, w - 28, 16, 400, 2);
      }
      if (group.tasks.length > 2) cursor = write(`외 ${group.tasks.length - 2}건`, x + 14, cursor + 3, w - 28, 13, 500);
      tile.height = cursor - top + 11;
      return tile;
    });
    const tileHeight = Math.max(...tiles.map((tile) => tile.height));
    tiles.forEach((tile) => { tile.height = tileHeight; });
    frame.height = top - y + tileHeight + 16;
    y += frame.height + GAP;
  }
  return { height: Math.ceil(y + MARGIN - GAP), paint };
}

const cache = new WeakMap<NotesDocument, { title: string; slide: MeetingSlide }>();

/** Both the meeting page and its standalone export use this same per-meeting PNG. */
export function meetingSlide(doc: NotesDocument, title = doc.title): MeetingSlide | undefined {
  const cached = cache.get(doc);
  if (cached && cached.title === title) return cached.slide;
  if (typeof CanvasRenderingContext2D === "undefined") return undefined;
  const canvas = document.createElement("canvas");
  try {
    const ctx = canvas.getContext("2d");
    if (!ctx) return undefined;
    const drawing = compose(doc, title, ctx);
    canvas.width = WIDTH * 2; canvas.height = drawing.height * 2;
    ctx.scale(2, 2); ctx.fillStyle = "#fcfcfa"; ctx.fillRect(0, 0, WIDTH, drawing.height);
    for (const draw of drawing.paint) draw();
    const src = canvas.toDataURL("image/png");
    if (!src.startsWith("data:image/png;base64,")) return undefined;
    const slide = { src, width: WIDTH, height: drawing.height, alt: [title, doc.summary.headline].filter(Boolean).join(" — ") };
    cache.set(doc, { title, slide });
    return slide;
  } catch (error) {
    // Browsers with canvas privacy restrictions can still show/export the detailed notes.
    if (error instanceof DOMException) return undefined;
    throw error;
  } finally {
    canvas.width = canvas.height = 0;
  }
}
