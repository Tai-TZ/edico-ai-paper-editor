import { useCallback, useRef, useState, type RefObject } from "react";

import { lineRows, nextRowCounts } from "@/lib/line-rows";
import type { RowPart, TextGeometry } from "@/lib/text-geometry";
import { useStableCallback } from "@/lib/use-stable-callback";

/** Before the field is on screen: a row to each line, of about the height it will have. */
const UNMEASURED: TextGeometry = {
  rowHeight: 21.45,
  rows: null,
  paddingTop: 0,
  paddingLeft: 0,
  wrapWidth: null,
  partsOf: () => [{ row: 0, left: 0, width: 0 }],
};

type Measured = {
  /** What decides how the text is laid out: the width it wraps at, and the type. */
  wrapWidth: number | null;
  type: string;
  lines: readonly string[];
  counts: readonly number[];
};

const NOTHING_MEASURED: Measured = { wrapWidth: null, type: "", lines: [], counts: [] };

/** What each mirror was last filled with. */
const filled = new WeakMap<HTMLElement, { lines: readonly string[]; elements: HTMLElement[] }>();

/**
 * Puts the lines in the mirror, each in an element of its own. While the editor is made wider or
 * narrower the same lines are asked for again and again, and stay where they are.
 */
function fill(mirror: HTMLElement, lines: readonly string[]): HTMLElement[] {
  const before = filled.get(mirror);
  if (before?.lines === lines) return before.elements;
  const elements = lines.map((line) => {
    const element = document.createElement("div");
    element.textContent = line;
    return element;
  });
  const all = document.createDocumentFragment();
  for (const element of elements) all.appendChild(element);
  mirror.replaceChildren(all);
  filled.set(mirror, { lines, elements });
  return elements;
}

/**
 * Browsers round the height of a line, so the computed `line-height` is not it: 21.45px becomes
 * 21.4375px, which is two and a half lines less by line 4500.
 */
function measureRowHeight(mirror: HTMLElement): number {
  const [row] = fill(mirror, ["x"]);
  return parseFloat(getComputedStyle(row).height) || UNMEASURED.rowHeight;
}

function measureParts(
  mirror: HTMLElement,
  { rowHeight, wrapWidth }: Pick<TextGeometry, "rowHeight" | "wrapWidth">,
  ...[line, from, to]: Parameters<TextGeometry["partsOf"]>
): ReturnType<TextGeometry["partsOf"]> {
  const [element] = fill(mirror, [line]);
  const text = element.firstChild;
  const nowhere: RowPart = { row: 0, left: 0, width: 0 };
  if (!text) return [nowhere];

  // A caret is beside the character that follows it, so where a line wraps it is on the lower row.
  const isCaret = from >= to;
  const atEnd = isCaret && from >= line.length;
  const range = document.createRange();
  range.setStart(text, atEnd ? line.length - 1 : from);
  range.setEnd(text, atEnd ? line.length : isCaret ? from + 1 : to);

  const origin = element.getBoundingClientRect();
  // Spaces at the end of a wrapped row reach past the edge, where the field shows nothing.
  const edge = wrapWidth ?? Infinity;
  const parts: RowPart[] = [];
  for (const rect of range.getClientRects()) {
    const row = Math.floor((rect.top + rect.height / 2 - origin.top) / rowHeight);
    const left = Math.min(rect.left - origin.left, edge);
    const right = Math.min(rect.right - origin.left, edge);
    const before = parts.at(-1);
    // The spaces a row ends with come apart from its words.
    if (before?.row === row && Math.abs(before.left + before.width - left) < 1) {
      before.width = right - before.left;
    } else parts.push({ row, left, width: right - left });
  }
  const [first = nowhere, ...rest] = parts;
  if (!isCaret) return [first, ...rest];
  return [{ ...first, left: atEnd ? first.left + first.width : first.left, width: 0 }];
}

/**
 * Where the text of the LaTeX field is laid out. The browser does not tell for a textarea, so a
 * hidden mirror of the same width and type, filled with the lines in question, is asked instead.
 * Only lines that changed are measured, unless the width or the type did.
 */
export function useTextGeometry({
  textareaRef,
  lines,
  wrap,
}: {
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  lines: readonly string[];
  /** Long lines continue on the next row. */
  wrap: boolean;
}) {
  const mirrorRef = useRef<HTMLDivElement>(null);
  const measuredRef = useRef(NOTHING_MEASURED);
  const geometryRef = useRef(UNMEASURED);
  const [geometry, setGeometry] = useState(UNMEASURED);

  /** For handlers and effects: up to date as soon as `measure` has run. */
  const getGeometry = useCallback(() => geometryRef.current, []);

  /** Returns whether the same text is now laid out anew, so that places in it have moved. */
  const measure = useStableCallback((): boolean => {
    const ta = textareaRef.current;
    const mirror = mirrorRef.current;
    if (!ta?.clientWidth || !mirror) return false; // not on screen

    const style = getComputedStyle(ta);
    const paddingTop = parseFloat(style.paddingTop) || 0;
    const paddingLeft = parseFloat(style.paddingLeft) || 0;
    const besideText =
      paddingLeft + (parseFloat(style.paddingRight) || 0) + ta.offsetWidth - ta.clientWidth;
    // `clientWidth` is rounded, and half a pixel can decide whether a word still fits.
    const wrapWidth = wrap ? Math.max(1, parseFloat(style.width) - besideText) : null;
    const type = `${style.fontSize} ${window.devicePixelRatio}`;

    const before = measuredRef.current;
    const sameType = before.type === type;
    const sameLayout = sameType && before.wrapWidth === wrapWidth;
    if (sameLayout && before.lines === lines) return false;
    const rowHeight = sameType ? geometryRef.current.rowHeight : measureRowHeight(mirror);
    if (!sameLayout) mirror.style.width = wrapWidth === null ? "" : `${wrapWidth}px`;
    const countRows = (some: readonly string[]) =>
      fill(mirror, some).map((element) =>
        Math.max(1, Math.round(element.offsetHeight / rowHeight)),
      );
    let { counts } = NOTHING_MEASURED;
    if (wrap) counts = sameLayout ? nextRowCounts(before, lines, countRows) : countRows(lines);
    measuredRef.current = { wrapWidth, type, lines, counts };
    if (sameLayout && counts === before.counts) return false;

    const next: TextGeometry = {
      rowHeight,
      rows: wrap ? lineRows(counts) : null,
      paddingTop,
      paddingLeft,
      wrapWidth,
      partsOf: (...place) => measureParts(mirror, next, ...place),
    };
    geometryRef.current = next;
    setGeometry(next);
    return !sameLayout && before !== NOTHING_MEASURED;
  });

  /** The type has changed, a font arrived: nothing measured so far holds. */
  const forgetMeasured = useCallback(() => {
    measuredRef.current = { ...measuredRef.current, type: "" };
  }, []);

  return { mirrorRef, geometry, getGeometry, measure, forgetMeasured };
}
