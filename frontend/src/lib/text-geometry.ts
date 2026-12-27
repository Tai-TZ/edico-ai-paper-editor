import type { LineRows } from "./line-rows";

/** A stretch of a line that is on one row; `row` counts from the first row of the line. */
export type RowPart = { row: number; left: number; width: number };

/** Where the text of the LaTeX field is laid out, in pixels from the top left of what it scrolls. */
export type TextGeometry = {
  rowHeight: number;
  rows: LineRows;
  paddingTop: number;
  paddingLeft: number;
  /** The width the lines wrap at; null when they do not wrap. */
  wrapWidth: number | null;
  /**
   * Where the columns [from, to) of a line are, a part for each row they are on. For `from === to`
   * the one place of a caret, `width` 0.
   */
  partsOf: (line: string, from: number, to: number) => [RowPart, ...RowPart[]];
};

export const topOfRow = ({ paddingTop, rowHeight }: TextGeometry, row: number) =>
  paddingTop + row * rowHeight;
