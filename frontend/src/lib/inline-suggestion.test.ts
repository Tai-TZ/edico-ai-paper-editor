import { describe, expect, it } from "vitest";

import { buildInlineSuggestionView } from "./inline-suggestion";

const view = (latex: string, suggestion: string, applyMode: string, originalText = latex) =>
  buildInlineSuggestionView(latex, { originalText, suggestion, applyMode })!;

describe("buildInlineSuggestionView", () => {
  it("marks only the lines a whole-file edit changes", () => {
    const result = view("a\nold one\nb\nold two\nc\n", "a\nnew one\nb\nnew two\nc\n", "document");
    expect(result.lines.map((line) => [line.kind, line.text])).toEqual([
      ["normal", "a"],
      ["del", "old one"],
      ["ins", "new one"],
      ["normal", "b"],
      ["del", "old two"],
      ["ins", "new two"],
      ["normal", "c"],
    ]);
    expect([result.changeStartLine, result.changeEndLine]).toEqual([2, 6]);
    expect(result.displayLatex.split("\n")).toHaveLength(result.lines.length);
  });

  it("still shows a passage edit as removed then added", () => {
    const result = view("a\nold\nb", "new", "selection", "old");
    expect(result.lines.map((line) => line.kind)).toEqual(["normal", "del", "ins", "normal"]);
  });

  it("shows an exact edit in full, as accepting applies it", () => {
    const latex = "a\nb\nc";
    const show = (start: number, end: number, suggestion: string) =>
      buildInlineSuggestionView(latex, {
        originalText: latex.slice(start, end),
        suggestion,
        applyMode: "selection",
        selectionStart: start,
        selectionEnd: end,
        exact: true,
      })!.lines.map((line) => `${line.kind} ${line.text}`);
    expect(show(2, 3, "one\ntwo\nthree\nfour")).toEqual([
      "normal a",
      "del b",
      "ins one",
      "ins two",
      "ins three",
      "ins four",
      "normal c",
    ]);
    expect(show(3, 3, "\nnew")).toEqual(["normal a", "normal b", "ins new", "normal c"]);
  });
});
