import { describe, expect, it } from "vitest";

import { getSelectionAnchor, readEditorSelection } from "./editor-selection-anchor";
import { lineRows } from "./line-rows";
import type { TextGeometry } from "./text-geometry";

/** Ten characters to a row, 8 by 20 pixels each. */
const layout = (rowCounts: number[] | null): TextGeometry => ({
  rowHeight: 20,
  rows: rowCounts && lineRows(rowCounts),
  paddingTop: 16,
  paddingLeft: 4,
  wrapWidth: rowCounts && 80,
  partsOf: (_line, from) => [
    rowCounts
      ? { row: Math.floor(from / 10), left: (from % 10) * 8, width: 0 }
      : { row: 0, left: from * 8, width: 0 },
  ],
});

const TEXT = "one\na paragraph of 26 letters\n\nend";
const field = (selectionStart: number, selectionEnd = selectionStart) =>
  ({
    value: TEXT,
    scrollTop: 0,
    scrollLeft: 0,
    selectionStart,
    selectionEnd,
  }) as HTMLTextAreaElement;

describe("getSelectionAnchor", () => {
  it("is on the line of the offset", () => {
    expect(getSelectionAnchor(field(0), 0, layout(null))).toEqual({
      top: 16,
      bottom: 36,
      left: 4,
      lineHeight: 20,
    });
    expect(getSelectionAnchor(field(0), TEXT.indexOf("of"), layout(null))).toMatchObject({
      top: 36,
      left: 4 + 12 * 8,
    });
  });

  it("is on the row of the offset where the line wraps", () => {
    const wrapped = layout([1, 3, 1, 1]);
    expect(getSelectionAnchor(field(0), TEXT.indexOf("of"), wrapped)).toMatchObject({
      top: 16 + 2 * 20,
      left: 4 + 2 * 8,
    });
    expect(getSelectionAnchor(field(0), TEXT.indexOf("end"), wrapped)).toMatchObject({
      top: 16 + 5 * 20,
      left: 4,
    });
  });

  it("takes an offset at a line break as the end of the line before it", () => {
    expect(getSelectionAnchor(field(0), 3, layout(null))).toMatchObject({ top: 16, left: 28 });
    expect(getSelectionAnchor(field(0), 4, layout(null))).toMatchObject({ top: 36, left: 4 });
  });

  it("follows the field as it scrolls", () => {
    const scrolled = { ...field(0), scrollTop: 30, scrollLeft: 10 };
    expect(getSelectionAnchor(scrolled, 0, layout(null))).toMatchObject({ top: -14, left: -6 });
  });
});

describe("readEditorSelection", () => {
  it("tells the text and its lines", () => {
    const start = TEXT.indexOf("paragraph");
    const picked = readEditorSelection(field(start, TEXT.length), layout(null));
    expect(picked?.context).toEqual({
      text: TEXT.slice(start),
      start,
      end: TEXT.length,
      lineStart: 2,
      lineEnd: 4,
    });
  });

  it("is nothing without a selection, or with only space in it", () => {
    expect(readEditorSelection(field(5), layout(null))).toBeNull();
    const gap = TEXT.indexOf("\n\n");
    expect(readEditorSelection(field(gap, gap + 2), layout(null))).toBeNull();
  });
});
