/**
 * Line diff for comparing a saved version with the current text (document history).
 *
 * Common leading and trailing lines are trimmed first, then the middle is aligned with a longest
 * common subsequence. A middle that is too large to align cheaply is divided at lines that both
 * sides have once; without any it is shown as removed then added, still correct, just less precise.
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

/** Cells in the alignment table beyond which the middle is divided first. */
const MAX_CELLS = 4_000_000;

function splitLines(text: string): string[] {
  if (!text) return [];
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  if (lines[lines.length - 1] === "") lines.pop();
  return lines;
}

/** Every line of `before` and `after`, marked same / removed / added, in order. */
export const diffLines = (before: string, after: string): DiffLine[] =>
  diffItems(splitLines(before), splitLines(after));

/** The same for texts that are already split, into lines or into words. */
export function diffItems(a: readonly string[], b: readonly string[]): DiffLine[] {
  const out: DiffLine[] = [];
  addDiff(out, a, b, 0, 0);
  return out;
}

/** Adds the comparison of `a` and `b`, which come after `oldNo` and `newNo` others. */
function addDiff(
  out: DiffLine[],
  a: readonly string[],
  b: readonly string[],
  oldNo: number,
  newNo: number,
): void {
  const same = (i: number, j: number) =>
    out.push({ kind: "same", text: a[i]!, oldNo: oldNo + i + 1, newNo: newNo + j + 1 });
  const del = (i: number) => out.push({ kind: "del", text: a[i]!, oldNo: oldNo + i + 1 });
  const ins = (j: number) => out.push({ kind: "ins", text: b[j]!, newNo: newNo + j + 1 });

  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start += 1;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA -= 1;
    endB -= 1;
  }
  for (let i = 0; i < start; i += 1) same(i, i);

  const n = endA - start;
  const m = endB - start;
  if (n * m > MAX_CELLS) {
    let i = start;
    let j = start;
    for (const [nextA, nextB] of anchors(a.slice(start, endA), b.slice(start, endB))) {
      const [inA, inB] = [start + nextA, start + nextB];
      addDiff(out, a.slice(i, inA), b.slice(j, inB), oldNo + i, newNo + j);
      same(inA, inB);
      i = inA + 1;
      j = inB + 1;
    }
    if (i > start) addDiff(out, a.slice(i, endA), b.slice(j, endB), oldNo + i, newNo + j);
    else {
      for (; i < endA; i += 1) del(i);
      for (; j < endB; j += 1) ins(j);
    }
  } else {
    // lcs[i][j] = length of the LCS of a[start + i:] and b[start + j:], in one flat array.
    const width = m + 1;
    const lcs = new Uint32Array((n + 1) * width);
    for (let i = n - 1; i >= 0; i -= 1) {
      for (let j = m - 1; j >= 0; j -= 1) {
        lcs[i * width + j] =
          a[start + i] === b[start + j]
            ? lcs[(i + 1) * width + j + 1]! + 1
            : Math.max(lcs[(i + 1) * width + j]!, lcs[i * width + j + 1]!);
      }
    }
    let i = 0;
    let j = 0;
    while (i < n || j < m) {
      if (i < n && j < m && a[start + i] === b[start + j]) {
        same(start + i, start + j);
        i += 1;
        j += 1;
      } else if (j < m && (i >= n || lcs[i * width + j + 1]! > lcs[(i + 1) * width + j]!)) {
        ins(start + j);
        j += 1;
      } else {
        del(start + i);
        i += 1;
      }
    }
  }
  for (let i = endA; i < a.length; i += 1) same(i, endB + i - endA);
}

/**
 * Where to divide texts that are too long to align at once: the items that both have exactly once,
 * as pairs of places, the most of them that are in the same order in both.
 */
function anchors(a: readonly string[], b: readonly string[]): [inA: number, inB: number][] {
  const placesOf = (items: readonly string[]) => {
    const places = new Map<string, number>();
    items.forEach((item, i) => places.set(item, places.has(item) ? -1 : i));
    return places;
  };
  const inB = placesOf(b);
  type Link = { at: [number, number]; before: Link | undefined };
  // ends[k] is the pair that ends an ordered run of k + 1 pairs the earliest in b.
  const ends: Link[] = [];
  for (const [item, i] of placesOf(a)) {
    const j = inB.get(item) ?? -1;
    if (i < 0 || j < 0) continue;
    let low = 0;
    let high = ends.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (ends[middle]!.at[1] < j) low = middle + 1;
      else high = middle;
    }
    ends[low] = { at: [i, j], before: ends[low - 1] };
  }
  const pairs: [number, number][] = [];
  for (let link = ends.at(-1); link; link = link.before) pairs.push(link.at);
  return pairs.reverse();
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
