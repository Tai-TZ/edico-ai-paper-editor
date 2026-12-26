import type { LineWindow } from "@/lib/line-window";

/**
 * Marks drawn over the LaTeX editor: other people's carets and selections (live editing) and
 * commented passages. Offsets are indexes into the editor text (UTF-16, like the textarea).
 */
export type EditorMark = {
  key: string;
  kind: "caret" | "selection" | "comment";
  start: number;
  end: number;
  color: string;
  /** Shown on a caret (the person's name). */
  label?: string;
};

/** One mark cut to one line: columns [colStart, colEnd) of `line` (0-based). */
export type MarkSegment = {
  key: string;
  kind: EditorMark["kind"];
  line: number;
  colStart: number;
  colEnd: number;
  /** The selection continues past the end of this line (draw the line break too). */
  throughEol: boolean;
  color: string;
  label?: string;
};

function lineStarts(text: string): number[] {
  const starts = [0];
  for (let i = 0; i < text.length; i += 1) if (text.charCodeAt(i) === 10) starts.push(i + 1);
  return starts;
}

function lineOf(starts: number[], offset: number): number {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= offset) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/** The parts of `marks` on the lines being drawn. */
export function markSegments(text: string, marks: EditorMark[], drawn: LineWindow): MarkSegment[] {
  if (!marks.length) return [];
  const starts = lineStarts(text);
  const lineEnd = (line: number) => {
    const next = line + 1 < starts.length ? starts[line + 1] - 1 : text.length;
    return text.charCodeAt(next - 1) === 13 ? next - 1 : next; // CRLF
  };
  const out: MarkSegment[] = [];
  for (const mark of marks) {
    const start = Math.max(0, Math.min(mark.start, mark.end, text.length));
    const end = Math.max(0, Math.min(Math.max(mark.start, mark.end), text.length));
    const first = lineOf(starts, start);
    if (mark.kind === "caret") {
      if (first < drawn.start || first >= drawn.end) continue;
      out.push({
        key: mark.key,
        kind: "caret",
        line: first,
        colStart: start - starts[first],
        colEnd: start - starts[first],
        throughEol: false,
        color: mark.color,
        label: mark.label,
      });
      continue;
    }
    if (end === start) continue;
    const last = lineOf(starts, end);
    const lastDrawn = Math.min(last, drawn.end - 1);
    for (let line = Math.max(first, drawn.start); line <= lastDrawn; line += 1) {
      const from = line === first ? start - starts[line] : 0;
      const stop = lineEnd(line) - starts[line];
      const to = line === last ? end - starts[line] : stop;
      if (to <= from && line !== first && to === 0) continue; // selection ends at a line start
      out.push({
        key: `${mark.key}:${line}`,
        kind: mark.kind,
        line,
        colStart: from,
        colEnd: Math.min(to, stop),
        throughEol: line < last,
        color: mark.color,
      });
    }
  }
  return out;
}
