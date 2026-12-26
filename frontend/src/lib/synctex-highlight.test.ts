import { describe, expect, it } from "vitest";

import { findClickedWord, wordAt, type ClickedText } from "./synctex-highlight";

/** Click on the first `word` of a printed text whose lines are given. */
function click(printed: string[], word: string): ClickedText {
  const index = printed.findIndex((line) => line.includes(word));
  const clicked = wordAt(printed, index, printed[index].indexOf(word) + 1);
  if (!clicked) throw new Error(`no word at ${word}`);
  return clicked;
}

function hit(source: string, line: number, clicked: ClickedText) {
  const found = findClickedWord(source, line, clicked);
  if (!found) return null;
  const text = source.split("\n")[found.line - 1];
  return `${found.line}: ${text.slice(0, found.start)}[${text.slice(found.start, found.end)}]`;
}

describe("wordAt", () => {
  it("reads the word and its neighbours, across the lines of the page", () => {
    expect(wordAt(["We train a dense", "Retriever, on two sets."], 1, 4)).toEqual({
      word: "retriever",
      before: ["dense", "a", "train", "we"],
      after: ["on", "two", "sets"],
    });
  });

  it("takes the word beside the click at its very end, and nothing in a gap", () => {
    expect(wordAt(["one two"], 0, 3)?.word).toBe("one");
    expect(wordAt(["one  two"], 0, 4)).toBeNull();
    expect(wordAt([], 0, 0)).toBeNull();
  });
});

describe("findClickedWord", () => {
  it("tells the same word apart in a paragraph written on one line", () => {
    const source = "The model reads the query. Then the model ranks each passage by the score.";
    const printed = [
      "The model reads the query. Then the",
      "model ranks each passage by the score.",
    ];

    expect(hit(source, 1, click(printed, "model ranks"))).toBe(
      "1: The model reads the query. Then the [model]",
    );
    expect(hit(source, 1, click(printed, "model reads"))).toBe("1: The [model]");
  });

  it("looks through commands", () => {
    const source =
      "We use \\textbf{dense} \\emph{retrieval}~\\cite{lee2020} for \\textit{open} questions.";

    expect(hit(source, 1, click(["We use dense retrieval [3] for open questions."], "retr"))).toBe(
      "1: We use \\textbf{dense} \\emph{[retrieval]",
    );
  });

  it("finds a word that is cut at the end of a printed line", () => {
    const source = "A paper about the evaluation of retrieval systems.";

    expect(hit(source, 1, click(["A paper about the evalu-", "ation of retrieval"], "evalu"))).toBe(
      "1: A paper about the [evaluation]",
    );
  });

  it("finds a point of a slide, although SyncTeX gives the end of the slide", () => {
    const slide = [
      "\\begin{frame}{Results}",
      "\\begin{itemize}",
      "\\item Recall grows with the index size",
      "\\item Latency grows with the query length",
      "\\end{itemize}",
      "\\end{frame}",
    ].join("\n");
    const printed = ["Results", "Recall grows with the index size", "Latency grows with the query"];

    expect(hit(slide, 6, click(printed, "grows with the index"))).toBe("3: \\item Recall [grows]");
    expect(hit(slide, 6, click(printed, "grows with the query"))).toBe("4: \\item Latency [grows]");
  });

  it("prefers the line SyncTeX gave between equals", () => {
    const source = ["The end of it.", "", "Something else.", "", "The end of it."].join("\n");

    expect(findClickedWord(source, 5, click(["The end of it."], "end"))?.line).toBe(5);
    expect(findClickedWord(source, 1, click(["The end of it."], "end"))?.line).toBe(1);
  });

  it("says so when the text is not in the source: a number TeX counted", () => {
    const source = "Figure~\\ref{fig:a} shows the loss after 3 epochs.\n\nSee also part 3.";

    expect(
      findClickedWord(source, 1, { word: "7", before: ["figure"], after: ["shows"] }),
    ).toBeNull();
    expect(
      findClickedWord("part 3 ends", 1, { word: "3", before: ["figure"], after: ["shows"] }),
    ).toBeNull();
  });

  it("stays quick on a very long line", () => {
    const source = "word ".repeat(200_000);
    const started = performance.now();
    findClickedWord(source, 1, { word: "word", before: ["word"], after: ["other"] });
    expect(performance.now() - started).toBeLessThan(3000);
  });
});
