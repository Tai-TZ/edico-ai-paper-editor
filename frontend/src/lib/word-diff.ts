/** Which words of a changed line are different, so that a long paragraph need not be read twice. */
import { diffItems, type DiffLine } from "@/lib/line-diff";

export type TextSpan = { start: number; end: number };

/** A line of a comparison. Without `words` it is new or gone as a whole. */
export type WordDiffLine = DiffLine & { words?: readonly TextSpan[] };

/** Below this share of common text, words that happen to be in both say nothing. */
const MIN_IN_COMMON = 1 / 3;

/** Spaces, a command, a number, a character of a script without spaces, a word, any other sign. */
const WORD =
  /\s+|\\(?:[a-z@]+|.)|\d+(?:[.,]\d+)*|(?=[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}]).|(?:(?![\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}])[\p{L}\p{M}\p{N}])+|./gisu;

function splitWords(text: string): { words: string[]; ends: number[] } {
  const words: string[] = [];
  const ends: number[] = [];
  for (const { 0: word, index } of text.matchAll(WORD)) {
    // To LaTeX a line break is a space, unless there is an empty line.
    words.push(!word.trim() && word.split("\n").length === 2 ? " " : word);
    ends.push(index + word.length);
  }
  return { words, ends };
}

type Change = { before: TextSpan; after: TextSpan };

const sizeOf = ({ before, after }: Change) =>
  Math.max(before.end - before.start, after.end - after.start);

const lengthOf = (spans: readonly TextSpan[]) =>
  spans.reduce((sum, { start, end }) => sum + end - start, 0);

/** Whether there is no line break between the words of one change and those of the next. */
function onOneLine(text: string, last: TextSpan, next: TextSpan): boolean {
  const from = last.start + text.slice(last.start, last.end).trimEnd().length;
  const to = next.end - text.slice(next.start, next.end).trimStart().length;
  return !text.slice(from, to).includes("\n");
}

/** Where the words of two texts differ, in each of them. Null when they have little in common. */
export function changedWords(
  before: string,
  after: string,
): { before: TextSpan[]; after: TextSpan[] } | null {
  const a = splitWords(before);
  const b = splitWords(after);
  const changes: Change[] = [];
  let inBefore = 0;
  let inAfter = 0;
  for (const { kind, oldNo, newNo } of diffItems(a.words, b.words)) {
    const start = { before: inBefore, after: inAfter };
    if (oldNo) inBefore = a.ends[oldNo - 1]!;
    if (newNo) inAfter = b.ends[newNo - 1]!;
    if (kind === "same") continue;
    let change: Change = {
      before: { start: start.before, end: inBefore },
      after: { start: start.after, end: inAfter },
    };
    // Changes on a line with less between them than they take up themselves read as one.
    for (let last = changes.at(-1); last; last = changes.at(-1)) {
      const between = change.before.start - last.before.end;
      const readAsOne =
        between <= Math.min(sizeOf(last), sizeOf(change)) &&
        onOneLine(before, last.before, change.before) &&
        onOneLine(after, last.after, change.after);
      if (between > 0 && !readAsOne) break;
      change = {
        before: { start: last.before.start, end: change.before.end },
        after: { start: last.after.start, end: change.after.end },
      };
      changes.pop();
    }
    changes.push(change);
  }

  const spans = {
    before: changes.map((change) => change.before),
    after: changes.map((change) => change.after),
  };
  const inCommon = before.length - lengthOf(spans.before);
  if (inCommon <= Math.min(before.length, after.length) * MIN_IN_COMMON) return null;
  const notEmpty = ({ start, end }: TextSpan) => start < end;
  return { before: spans.before.filter(notEmpty), after: spans.after.filter(notEmpty) };
}

/** The part of a span that is on a line, without the spaces around its words. */
function onLine(text: string, start: number, end: number): TextSpan[] {
  const from = Math.max(0, start);
  const part = text.slice(from, Math.max(0, end));
  const words = part.trim();
  if (!words) return part ? [{ start: from, end: from + part.length }] : [];
  const first = from + part.indexOf(words);
  return [{ start: first, end: first + words.length }];
}

/** Gives the spans of a joined text to its lines. */
function wordsOfLines(lines: readonly DiffLine[], spans: readonly TextSpan[]): WordDiffLine[] {
  let offset = 0;
  return lines.map((line) => {
    const { text } = line;
    const words = spans.flatMap(({ start, end }) => onLine(text, start - offset, end - offset));
    offset += text.length + 1;
    const whole = words.length === 1 && lengthOf(words) === text.trim().length;
    return whole ? line : { ...line, words };
  });
}

/** Adds the words that changed to lines that came in the place of others. */
export function withChangedWords(lines: readonly DiffLine[]): WordDiffLine[] {
  const out: WordDiffLine[] = [];
  let at = 0;
  while (at < lines.length) {
    let end = at;
    while (end < lines.length && lines[end]!.kind !== "same") end += 1;
    const group = lines.slice(at, end);
    const removed = group.filter((line) => line.kind === "del");
    const added = group.filter((line) => line.kind === "ins");
    const textOf = (some: readonly DiffLine[]) => some.map((line) => line.text).join("\n");
    const words =
      removed.length && added.length ? changedWords(textOf(removed), textOf(added)) : null;
    if (words) {
      const before = wordsOfLines(removed, words.before);
      const after = wordsOfLines(added, words.after);
      for (const { kind } of group) out.push((kind === "del" ? before : after).shift()!);
    } else out.push(...group);
    if (end < lines.length) out.push(lines[end]!);
    at = end + 1;
  }
  return out;
}
