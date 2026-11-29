import { describe, expect, it } from "vitest";

import { markSegments } from "./editor-marks";

const text = "first line\nsecond line\nthird";

describe("markSegments", () => {
  it("places a caret on its line and column", () => {
    const [caret] = markSegments(text, [
      { key: "c", kind: "caret", start: 14, end: 14, color: "#000", label: "Ann" },
    ]);
    expect(caret).toMatchObject({ line: 1, colStart: 3, label: "Ann" });
  });

  it("cuts a selection into one segment per line", () => {
    const segments = markSegments(text, [
      { key: "s", kind: "selection", start: 6, end: 26, color: "#000" },
    ]);
    expect(segments.map((s) => [s.line, s.colStart, s.colEnd, s.throughEol])).toEqual([
      [0, 6, 10, true],
      [1, 0, 11, true],
      [2, 0, 3, false],
    ]);
  });

  it("does not draw an empty piece when a selection ends at a line start", () => {
    const segments = markSegments(text, [
      { key: "s", kind: "comment", start: 0, end: 11, color: "#000" },
    ]);
    expect(segments.map((s) => s.line)).toEqual([0]);
  });

  it("clamps marks to the text and skips empty selections", () => {
    expect(
      markSegments(text, [{ key: "e", kind: "selection", start: 3, end: 3, color: "#000" }]),
    ).toEqual([]);
    const [caret] = markSegments(text, [
      { key: "c", kind: "caret", start: 999, end: 999, color: "#000" },
    ]);
    expect(caret).toMatchObject({ line: 2, colStart: 5 });
  });

  it("handles CRLF line ends", () => {
    const segments = markSegments("ab\r\ncd", [
      { key: "s", kind: "selection", start: 0, end: 6, color: "#000" },
    ]);
    expect(segments.map((s) => [s.line, s.colStart, s.colEnd])).toEqual([
      [0, 0, 2],
      [1, 0, 2],
    ]);
  });
});
