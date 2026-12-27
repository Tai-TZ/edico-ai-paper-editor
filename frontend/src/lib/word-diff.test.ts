import { describe, expect, it } from "vitest";

import { diffLines } from "./line-diff";
import { changedWords, withChangedWords } from "./word-diff";

/** The two texts with what changed in brackets. */
function marked(before: string, after: string): string[] | null {
  const words = changedWords(before, after);
  if (!words) return null;
  const show = (text: string, spans: readonly { start: number; end: number }[]) =>
    spans.reduceRight(
      (shown, { start, end }) =>
        `${shown.slice(0, start)}[${text.slice(start, end)}]${shown.slice(end)}`,
      text,
    );
  return [show(before, words.before), show(after, words.after)];
}

describe("changedWords", () => {
  it("finds the words that changed in a sentence", () => {
    expect(
      marked("This paper study how trees grow.", "This paper studies how trees grow."),
    ).toEqual(["This paper [study] how trees grow.", "This paper [studies] how trees grow."]);
  });

  it("finds words that were only added, or only taken out", () => {
    expect(marked("See this.", "See this~\\cite{k}.")).toEqual([
      "See this.",
      "See this[~\\cite{k}].",
    ]);
    expect(marked("It is really very warm today.", "It is warm today.")).toEqual([
      "It is [really very ]warm today.",
      "It is warm today.",
    ]);
  });

  it("takes commands, numbers and words with accents whole", () => {
    expect(marked("a \\textbf{b} costs 3.25 here", "a \\textit{b} costs 3.75 here")).toEqual([
      "a [\\textbf]{b} costs [3.25] here",
      "a [\\textit]{b} costs [3.75] here",
    ]);
    expect(marked("Nhiệt độ tăng mạnh ở thành phố", "Nhiệt độ giảm mạnh ở thành phố")).toEqual([
      "Nhiệt độ [tăng] mạnh ở thành phố",
      "Nhiệt độ [giảm] mạnh ở thành phố",
    ]);
  });

  it("compares Chinese and Japanese, which have no spaces, by character", () => {
    expect(marked("気温は上昇した。", "気温は低下した。")).toEqual([
      "気温は[上昇]した。",
      "気温は[低下]した。",
    ]);
  });

  it("marks a rewritten phrase as one, not each word around a short one that stayed", () => {
    expect(
      marked("The heat of cities rises in the summer.", "The warmth of towns rises in the summer."),
    ).toEqual([
      "The [heat of cities] rises in the summer.",
      "The [warmth of towns] rises in the summer.",
    ]);
  });

  it("does not take a line that is wrapped elsewhere for a change", () => {
    expect(marked("one two\nthree four five", "one two three\nfour 5")).toEqual([
      "one two\nthree four [five]",
      "one two three\nfour [5]",
    ]);
    expect(marked("one two\nthree", "one two\n\nthree")).toEqual([
      "one two[\n]three",
      "one two[\n\n]three",
    ]);
  });

  it("says nothing about texts that have little in common", () => {
    expect(marked("We looked at some trees.", "Shade lowers the temperature.")).toBeNull();
    expect(marked("", "new")).toBeNull();
  });

  it("stays fast on a long paragraph and gives up on a whole chapter", () => {
    const words = (count: number, every: number) =>
      Array.from({ length: count }, (_, i) => (i % every ? `word${i % 97}` : `changed${i}`)).join(
        " ",
      );
    const started = performance.now();
    expect(changedWords(words(900, 1000), words(900, 9))).not.toBeNull();
    expect(changedWords(words(9000, 10_000), `x ${words(9000, 9)} y`)).toBeNull();
    expect(performance.now() - started).toBeLessThan(1500);
  });
});

describe("withChangedWords", () => {
  const show = (before: string, after: string) =>
    withChangedWords(diffLines(before, after)).map(({ kind, text, words }) => [
      kind,
      text,
      words?.map(({ start, end }) => text.slice(start, end)),
    ]);

  it("gives each changed line its own words", () => {
    expect(
      show("same\nthe old tree\nand its leaf\nend", "same\nthe new tree\nand its leaves\nend"),
    ).toEqual([
      ["same", "same", undefined],
      ["del", "the old tree", ["old"]],
      ["del", "and its leaf", ["leaf"]],
      ["ins", "the new tree", ["new"]],
      ["ins", "and its leaves", ["leaves"]],
      ["same", "end", undefined],
    ]);
  });

  it("leaves lines that are new or gone as a whole without words", () => {
    expect(show("a", "a\nb")).toEqual([
      ["same", "a", undefined],
      ["ins", "b", undefined],
    ]);
    expect(show("one long line of text here", "one long line of prose here\n\\label{a}")).toEqual([
      ["del", "one long line of text here", ["text"]],
      ["ins", "one long line of prose here", ["prose"]],
      ["ins", "\\label{a}", undefined],
    ]);
  });

  it("gives no words to the side where nothing was taken out", () => {
    expect(show("See this.", "See this now.")).toEqual([
      ["del", "See this.", []],
      ["ins", "See this now.", ["now"]],
    ]);
  });

  it("compares each group of changes by itself", () => {
    expect(
      show("a cat sat\nx\na dog sat", "a cow sat\nx\na pig sat").map(([, , words]) => words),
    ).toEqual([["cat"], ["cow"], undefined, ["dog"], ["pig"]]);
  });
});
