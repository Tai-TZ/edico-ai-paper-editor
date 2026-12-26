/**
 * Line diff for comparing a saved version with the current text (document history).
 *
 * Common leading and trailing lines are trimmed first, then the middle is aligned with a longest
 * common subsequence. When the middle is too large to align cheaply it is shown as removed then
 * added, which is still correct, just less precise.
 */
import { deltaBetween, minimalEdit, transformPosition } from "@/lib/collab/text-diff";

export type DiffLine = {
  kind: "same" | "del" | "ins";
  text: string;
  oldNo?: number;
  newNo?: number;
};

export type DiffHunk = { lines: DiffLine[] };

export type FileDiff = { added: number; removed: number; hunks: DiffHunk[] };

/** Cells in the alignment table beyond which the middle is shown as a block replace. */
const MAX_CELLS = 4_000_000;

function splitLines(text: string): string[] {
  if (!text) return [];
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  if (lines[lines.length - 1] === "") lines.pop();
  return lines;
}

/** Every line of `before` and `after`, marked same / removed / added, in order. */
export function diffLines(before: string, after: string): DiffLine[] {
  const a = splitLines(before);
  const b = splitLines(after);
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start += 1;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA -= 1;
    endB -= 1;
  }
  const out: DiffLine[] = [];
  for (let i = 0; i < start; i += 1)
    out.push({ kind: "same", text: a[i]!, oldNo: i + 1, newNo: i + 1 });

  const midA = a.slice(start, endA);
  const midB = b.slice(start, endB);
  const n = midA.length;
  const m = midB.length;
  if (n * m > MAX_CELLS) {
    midA.forEach((text, i) => out.push({ kind: "del", text, oldNo: start + i + 1 }));
    midB.forEach((text, j) => out.push({ kind: "ins", text, newNo: start + j + 1 }));
  } else {
    // lcs[i][j] = length of the LCS of midA[i:] and midB[j:], in one flat array.
    const width = m + 1;
    const lcs = new Uint32Array((n + 1) * width);
    for (let i = n - 1; i >= 0; i -= 1) {
      for (let j = m - 1; j >= 0; j -= 1) {
        lcs[i * width + j] =
          midA[i] === midB[j]
            ? lcs[(i + 1) * width + j + 1]! + 1
            : Math.max(lcs[(i + 1) * width + j]!, lcs[i * width + j + 1]!);
      }
    }
    let i = 0;
    let j = 0;
    while (i < n || j < m) {
      if (i < n && j < m && midA[i] === midB[j]) {
        out.push({ kind: "same", text: midA[i]!, oldNo: start + i + 1, newNo: start + j + 1 });
        i += 1;
        j += 1;
      } else if (j < m && (i >= n || lcs[i * width + j + 1]! > lcs[(i + 1) * width + j]!)) {
        out.push({ kind: "ins", text: midB[j]!, newNo: start + j + 1 });
        j += 1;
      } else {
        out.push({ kind: "del", text: midA[i]!, oldNo: start + i + 1 });
        i += 1;
      }
    }
  }
  const shift = endB - endA;
  for (let i = endA; i < a.length; i += 1) {
    out.push({ kind: "same", text: a[i]!, oldNo: i + 1, newNo: i + 1 + shift });
  }
  return out;
}

/**
 * The line of `after` that line `line` of `before` has become. A line that was changed or taken out
 * gives the one now in its place.
 */
export function lineAfter(before: string, after: string, line: number): number {
  if (before === after) return line;
  let above = { oldNo: 0, newNo: 0 };
  let lastLine = splitLines(after).length;
  for (const { oldNo, newNo } of diffLines(before, after)) {
    if (!oldNo || !newNo) continue;
    if (oldNo === line) return newNo;
    if (oldNo > line) {
      lastLine = newNo - 1;
      break;
    }
    above = { oldNo, newNo };
  }
  return Math.max(1, Math.min(above.newNo + line - above.oldNo, lastLine));
}

/** Where `offset` is after the one replace that makes `after`; null inside what it replaces. */
function offsetAround(before: string, after: string, offset: number): number | null {
  const edit = minimalEdit(before, after);
  if (edit && offset > edit.index && offset < edit.index + edit.deleteCount) return null;
  return transformPosition(offset, deltaBetween(before, after));
}

/** The same for several changes, line by line; `onLine` finds the place on a line that changed. */
function offsetByLine(
  before: string,
  after: string,
  offset: number,
  onLine: (was: string, is: string, column: number) => number,
): number {
  const around = offsetAround(before, after, offset);
  if (around !== null) return around;
  const above = before.slice(0, offset).split("\n");
  const lines = after.split("\n");
  const line = lineAfter(before, after, above.length) - 1;
  const start = lines.slice(0, line).reduce((sum, { length }) => sum + length + 1, 0);
  const was = before.split("\n")[above.length - 1]!;
  return start + onLine(was, lines[line] ?? "", above.at(-1)!.length);
}

/**
 * Where a caret at `offset` of `before` is in `after`. Between the changes of a "Replace all" it
 * stays on its line, and at its word there: a paragraph is often one line.
 */
export function offsetAfter(before: string, after: string, offset: number): number {
  const wordsAsLines = (line: string) => line.replaceAll(" ", "\n");
  return offsetByLine(before, after, offset, (was, is, column) =>
    offsetByLine(wordsAsLines(was), wordsAsLines(is), column, (_word, now, at) =>
      Math.min(at, now.length),
    ),
  );
}

/** The changes with `context` unchanged lines around each, and the line counts. */
export function diffFile(before: string, after: string, context = 3): FileDiff {
  const lines = diffLines(before, after);
  const changed = lines.map((line) => line.kind !== "same");
  const keep = changed.map((_, index) => {
    for (
      let k = Math.max(0, index - context);
      k <= Math.min(lines.length - 1, index + context);
      k += 1
    ) {
      if (changed[k]) return true;
    }
    return false;
  });
  const hunks: DiffHunk[] = [];
  let current: DiffLine[] | null = null;
  lines.forEach((line, index) => {
    if (keep[index]) {
      current ??= [];
      current.push(line);
    } else if (current) {
      hunks.push({ lines: current });
      current = null;
    }
  });
  if (current) hunks.push({ lines: current });
  return {
    added: lines.filter((line) => line.kind === "ins").length,
    removed: lines.filter((line) => line.kind === "del").length,
    hunks,
  };
}
