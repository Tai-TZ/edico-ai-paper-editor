import { sharedEnds } from "@/lib/line-rows";
import type { Misspelling } from "./check";
import type { LineMisspelling } from "./messages";

/** The misspellings of a text by line, for the lines they were found in. */
export type SpellingMarks = {
  lines: readonly string[];
  byLine: ReadonlyMap<number, readonly Misspelling[]>;
};

/** What the LaTeX field needs to show misspellings and to correct them. */
export type Spelling = SpellingMarks & {
  /** What a word was meant to be, the likeliest first. */
  suggest: (word: string, vietnamese: boolean) => Promise<string[]>;
};

/** From places in the text to places in its lines. Both are in order. */
export function toLinePlaces(text: string, found: readonly Misspelling[]): LineMisspelling[] {
  let line = 0;
  let lineStart = 0;
  return found.map(({ start, end, vietnamese }) => {
    for (let at = text.indexOf("\n", lineStart); at >= 0 && at < start;) {
      line += 1;
      lineStart = at + 1;
      at = text.indexOf("\n", lineStart);
    }
    return { line, start: start - lineStart, end: end - lineStart, vietnamese };
  });
}

export function marksOf(text: string, found: readonly LineMisspelling[]): SpellingMarks {
  const byLine = new Map<number, Misspelling[]>();
  for (const { line, ...place } of found) {
    const marks = byLine.get(line);
    if (marks) marks.push(place);
    else byLine.set(line, [place]);
  }
  return { lines: text.split(/\r?\n/), byLine };
}

const WORD_PART = /[\p{L}\p{M}\p{N}]/u;

/** Those of a line that are not touched by the change made to it, at their new places. */
function shiftInLine(marks: readonly Misspelling[], before: string, after: string): Misspelling[] {
  const shared = Math.min(before.length, after.length);
  let prefix = 0;
  while (prefix < shared && before[prefix] === after[prefix]) prefix += 1;
  let suffix = 0;
  while (
    suffix < shared - prefix &&
    before[before.length - 1 - suffix] === after[after.length - 1 - suffix]
  ) {
    suffix += 1;
  }
  const moved = after.length - before.length;
  /** Nothing was typed onto the word itself. */
  const isWhole = ({ start, end }: Misspelling) =>
    !WORD_PART.test(after.charAt(start - 1)) && !WORD_PART.test(after.charAt(end));
  return marks.flatMap((mark) => {
    if (mark.end <= prefix) return isWhole(mark) ? [mark] : [];
    if (mark.start < before.length - suffix) return [];
    const now = { ...mark, start: mark.start + moved, end: mark.end + moved };
    return isWhole(now) ? [now] : [];
  });
}

/**
 * The marks for the text as it is now, until it is checked again: they move along with their lines,
 * and a word being changed loses its own.
 */
export function followText(
  marks: SpellingMarks,
  lines: readonly string[],
): SpellingMarks["byLine"] {
  const { prefix, suffix } = sharedEnds(marks.lines, lines);
  if (prefix === lines.length && lines.length === marks.lines.length) return marks.byLine;
  const moved = lines.length - marks.lines.length;
  const changedOne =
    marks.lines.length - prefix - suffix === 1 && lines.length === marks.lines.length;
  const byLine = new Map<number, readonly Misspelling[]>();
  for (const [line, found] of marks.byLine) {
    if (line < prefix) byLine.set(line, found);
    else if (line >= marks.lines.length - suffix) byLine.set(line + moved, found);
    else if (changedOne) {
      const kept = shiftInLine(found, marks.lines[line]!, lines[line]!);
      if (kept.length) byLine.set(line, kept);
    }
  }
  return byLine;
}

export type Place = { line: number; column: number };

export function placeOf(text: string, offset: number): Place {
  let line = 0;
  let start = 0;
  for (let at = text.indexOf("\n"); at >= 0 && at < offset; at = text.indexOf("\n", at + 1)) {
    line += 1;
    start = at + 1;
  }
  return { line, column: offset - start };
}

export function offsetOf(text: string, { line, column }: Place): number {
  let start = 0;
  for (let at = 0; at < line; at += 1) start = text.indexOf("\n", start) + 1;
  return start + column;
}

/** The misspelling a place is in or beside. */
export function markAt(
  byLine: SpellingMarks["byLine"],
  { line, column }: Place,
): LineMisspelling | null {
  const mark = byLine.get(line)?.find(({ start, end }) => start <= column && column <= end);
  return mark ? { ...mark, line } : null;
}

/** The first one after a place, or else the first of the text. */
export function nextMark(byLine: SpellingMarks["byLine"], place: Place): LineMisspelling | null {
  const inOrder = [...byLine.keys()].sort((a, b) => a - b);
  for (const line of inOrder) {
    if (line < place.line) continue;
    const mark = byLine.get(line)!.find(({ start }) => line > place.line || start > place.column);
    if (mark) return { ...mark, line };
  }
  const first = inOrder[0];
  return first === undefined ? null : { ...byLine.get(first)![0]!, line: first };
}
