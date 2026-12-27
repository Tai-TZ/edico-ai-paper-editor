import { firstRowOf } from "./line-rows";
import { topOfRow, type TextGeometry } from "./text-geometry";

export type EditorSelectionContext = {
  text: string;
  start: number;
  end: number;
  lineStart: number;
  lineEnd: number;
};

export type SelectionAnchor = {
  /** Top of the row the selection ends on (px, textarea-local). */
  top: number;
  /** Bottom of that row (px, textarea-local). */
  bottom: number;
  left: number;
  lineHeight: number;
};

type Field = Pick<HTMLTextAreaElement, "value" | "scrollTop" | "scrollLeft">;

/** The line an offset is on, from 1. */
function lineAt(value: string, offset: number): number {
  let line = 1;
  for (let at = value.indexOf("\n"); at >= 0 && at < offset; at = value.indexOf("\n", at + 1)) {
    line += 1;
  }
  return line;
}

/** Caret anchor at `offset`, relative to the textarea's padding box (scroll-adjusted). */
export function getSelectionAnchor(
  { value, scrollTop, scrollLeft }: Field,
  offset: number,
  geometry: TextGeometry,
): SelectionAnchor {
  const start = offset > 0 ? value.lastIndexOf("\n", offset - 1) + 1 : 0;
  const end = value.indexOf("\n", offset);
  const text = value.slice(start, end < 0 ? value.length : end);
  const [caret] = geometry.partsOf(text, offset - start, offset - start);
  const row = firstRowOf(geometry.rows, lineAt(value, offset) - 1) + caret.row;

  const top = topOfRow(geometry, row) - scrollTop;
  return {
    top,
    bottom: top + geometry.rowHeight,
    left: geometry.paddingLeft + caret.left - scrollLeft,
    lineHeight: geometry.rowHeight,
  };
}

export function readEditorSelection(
  textarea: HTMLTextAreaElement,
  geometry: TextGeometry,
): { context: EditorSelectionContext; anchor: SelectionAnchor } | null {
  const { value, selectionStart: start, selectionEnd: end } = textarea;
  if (start === end) return null;

  const text = value.slice(start, end);
  if (!text.trim()) return null;

  return {
    context: { text, start, end, lineStart: lineAt(value, start), lineEnd: lineAt(value, end) },
    anchor: getSelectionAnchor(textarea, end, geometry),
  };
}
