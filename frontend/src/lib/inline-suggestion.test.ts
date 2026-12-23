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

  it("shows text inserted at a position, which replaces nothing", () => {
    const insert = (latex: string, at: number, suggestion: string) =>
      buildInlineSuggestionView(latex, {
        originalText: "",
        suggestion,
        applyMode: "selection",
        selectionStart: at,
        selectionEnd: at,
      })!.lines.map((line) => [line.kind, line.text]);
    expect(insert("a\n\nb", 1, "\n\nnew")).toEqual([
      ["normal", "a"],
      ["normal", ""],
      ["ins", "new"],
      ["ins", ""],
      ["normal", "b"],
    ]);
    expect(insert("See this.", 8, "~\\cite{k}")).toEqual([
      ["del", "See this."],
      ["ins", "See this~\\cite{k}."],
    ]);
  });

  it("still shows a passage edit as removed then added", () => {
    const result = view("a\nold\nb", "new", "selection", "old");
    expect(result.lines.map((line) => line.kind)).toEqual(["normal", "del", "ins", "normal"]);
  });
});
