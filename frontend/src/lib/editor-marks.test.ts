import { describe, expect, it } from "vitest";

import { markSegments } from "./editor-marks";

const text = "first line\nsecond line\nthird";
const all = { start: 0, end: 20 };

describe("markSegments", () => {
  it("places a caret on its line and column", () => {
    const [caret] = markSegments(
      text,
      [{ key: "c", kind: "caret", start: 14, end: 14, color: "#000", label: "Ann" }],
      all,
    );
    expect(caret).toMatchObject({ line: 1, colStart: 3, label: "Ann" });
  });

  it("cuts a selection into one segment per line", () => {
    const segments = markSegments(
      text,
      [{ key: "s", kind: "selection", start: 6, end: 26, color: "#000" }],
      all,
    );
    expect(segments.map((s) => [s.line, s.colStart, s.colEnd, s.throughEol])).toEqual([
      [0, 6, 10, true],
      [1, 0, 11, true],
      [2, 0, 3, false],
    ]);
  });

  it("does not draw an empty piece when a selection ends at a line start", () => {
    const segments = markSegments(
      text,
      [{ key: "s", kind: "comment", start: 0, end: 11, color: "#000" }],
      all,
    );
    expect(segments.map((s) => s.line)).toEqual([0]);
  });

  it("clamps marks to the text and skips empty selections", () => {
    expect(
      markSegments(text, [{ key: "e", kind: "selection", start: 3, end: 3, color: "#000" }], all),
    ).toEqual([]);
    const [caret] = markSegments(
      text,
      [{ key: "c", kind: "caret", start: 999, end: 999, color: "#000" }],
      all,
    );
    expect(caret).toMatchObject({ line: 2, colStart: 5 });
  });

  it("handles CRLF line ends", () => {
    const segments = markSegments(
      "ab\r\ncd",
      [{ key: "s", kind: "selection", start: 0, end: 6, color: "#000" }],
      all,
    );
    expect(segments.map((s) => [s.line, s.colStart, s.colEnd])).toEqual([
      [0, 0, 2],
      [1, 0, 2],
    ]);
  });

  it("cuts only the lines being drawn, also far into a select-all", () => {
    const long = Array.from({ length: 2000 }, (_, i) => `line ${i}`).join("\n");
    const everything = { key: "s", kind: "selection" as const, start: 0, end: long.length };
    const segments = markSegments(long, [{ ...everything, color: "#000" }], {
      start: 1500,
      end: 1503,
    });
    expect(segments.map((s) => [s.line, s.colStart, s.throughEol])).toEqual([
      [1500, 0, true],
      [1501, 0, true],
      [1502, 0, true],
    ]);
  });

  it("leaves out a caret on a line that is not drawn", () => {
    const caret = { key: "c", kind: "caret" as const, start: 14, end: 14, color: "#000" };
    expect(markSegments(text, [caret], { start: 2, end: 3 })).toEqual([]);
  });
});
