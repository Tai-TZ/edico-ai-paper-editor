/**
 * Text helpers for live editing: the smallest edit between two versions of a file, and where a
 * cursor ends up after a remote change. Indexes are UTF-16 code units, like Y.Text and textarea.
 */

export type TextEdit = { index: number; deleteCount: number; insert: string };

/** The single replace that turns `prev` into `next` (common prefix and suffix kept). */
export function minimalEdit(prev: string, next: string): TextEdit | null {
  if (prev === next) return null;
  let start = 0;
  const max = Math.min(prev.length, next.length);
  while (start < max && prev.charCodeAt(start) === next.charCodeAt(start)) start += 1;
  let endPrev = prev.length;
  let endNext = next.length;
  while (
    endPrev > start &&
    endNext > start &&
    prev.charCodeAt(endPrev - 1) === next.charCodeAt(endNext - 1)
  ) {
    endPrev -= 1;
    endNext -= 1;
  }
  // Never split a surrogate pair (an emoji): widen the edit to whole code points.
  if (
    start > 0 &&
    isLowSurrogate(next.charCodeAt(start)) &&
    isHighSurrogate(next.charCodeAt(start - 1))
  ) {
    start -= 1;
  }
  if (endNext < next.length && isLowSurrogate(next.charCodeAt(endNext)) && endNext > start) {
    endPrev += 1;
    endNext += 1;
  }
  return { index: start, deleteCount: endPrev - start, insert: next.slice(start, endNext) };
}

function isHighSurrogate(code: number): boolean {
  return code >= 0xd800 && code <= 0xdbff;
}

function isLowSurrogate(code: number): boolean {
  return code >= 0xdc00 && code <= 0xdfff;
}

/** A Y.Text delta (what a remote transaction did to a file). */
export type TextDelta = { retain?: number; insert?: string | object; delete?: number }[];

/** The delta of turning `prev` into `next` with one replace, for a change no Y.Text reported. */
export function deltaBetween(prev: string, next: string): TextDelta {
  const edit = minimalEdit(prev, next);
  if (!edit) return [];
  return [{ retain: edit.index }, { delete: edit.deleteCount }, { insert: edit.insert }];
}

/**
 * Where `position` is after `delta`. An insert exactly at the position pushes it right, so a
 * collaborator typing at your caret does not pull your caret into their text.
 */
export function transformPosition(
  position: number,
  delta: TextDelta,
  assoc: "left" | "right" = "right",
): number {
  let index = 0; // position in the old text
  let shift = 0;
  for (const op of delta) {
    if (index > position) break;
    if (op.retain !== undefined) {
      index += op.retain;
    } else if (op.insert !== undefined) {
      const length = typeof op.insert === "string" ? op.insert.length : 1;
      if (index < position || (index === position && assoc === "right")) shift += length;
    } else if (op.delete !== undefined) {
      const removed = Math.min(op.delete, Math.max(0, position - index));
      shift -= removed;
      index += op.delete;
    }
  }
  return Math.max(0, position + shift);
}
