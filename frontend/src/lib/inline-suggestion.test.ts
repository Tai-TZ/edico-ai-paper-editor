import { describe, expect, it } from "vitest";

import { buildInlineSuggestionView } from "./inline-suggestion";

const view = (latex: string, suggestion: string, applyMode: string, originalText = latex) =>
  buildInlineSuggestionView(latex, { originalText, suggestion, applyMode })!;

describe("buildInlineSuggestionView", () => {
  it("marks only the lines a whole-file edit changes", () => {
    const result = view("a\nold one\nb\nold two\nc\n", "a\nnew one\nb\nnew two\nc\n", "document");
    expect(result.lines.map((line) => [line.kind, line.text])).toEqual([
      ["same", "a"],
      ["del", "old one"],
      ["ins", "new one"],
      ["same", "b"],
      ["del", "old two"],
      ["ins", "new two"],
      ["same", "c"],
    ]);
    expect(result.changeStartLine).toBe(2);
    expect(result.lines.map((line) => line.oldNo)).toEqual([1, 2, undefined, 3, 4, undefined, 5]);
    expect(result.displayLatex.split("\n")).toHaveLength(result.lines.length);
  });

  it("points at the words that changed in a long line", () => {
    const result = view("Shade reduce the heat.", "Shade reduces the heat.", "selection");
    expect(result.lines.map((line) => line.words)).toEqual([
      [{ start: 6, end: 12 }],
      [{ start: 6, end: 13 }],
    ]);
  });

  it("shows text inserted at a position, which replaces nothing", () => {
    const insert = (latex: string, at: number, suggestion: string) =>
      buildInlineSuggestionView(latex, {
        originalText: "",
        suggestion,
        applyMode: "selection",
        selectionStart: at,
        selectionEnd: at,
        exact: true,
      })!.lines.map((line) => [line.kind, line.text]);
    expect(insert("a\n\nb", 1, "\n\nnew")).toEqual([
      ["same", "a"],
      ["same", ""],
      ["ins", "new"],
      ["ins", ""],
      ["same", "b"],
    ]);
    expect(insert("See this.", 8, "~\\cite{k}")).toEqual([
      ["del", "See this."],
      ["ins", "See this~\\cite{k}."],
    ]);
  });

  it("still shows a passage edit as removed then added", () => {
    const result = view("a\nold\nb", "new", "selection", "old");
    expect(result.lines.map((line) => line.kind)).toEqual(["same", "del", "ins", "same"]);
  });

  it("keeps the rest of the line when the passage starts in the middle of it", () => {
    const latex = "One stays. Two goes.\nEnd";
    const result = buildInlineSuggestionView(latex, {
      originalText: "Two goes.",
      suggestion: "Two came.",
      applyMode: "selection",
      selectionStart: 11,
      selectionEnd: 20,
    })!;
    expect(result.lines.map((line) => `${line.kind} ${line.text}`)).toEqual([
      "del One stays. Two goes.",
      "ins One stays. Two came.",
      "same End",
    ]);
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
      "same a",
      "del b",
      "ins one",
      "ins two",
      "ins three",
      "ins four",
      "same c",
    ]);
    expect(show(3, 3, "\nnew")).toEqual(["same a", "same b", "ins new", "same c"]);
  });
});
