import { describe, expect, it } from "vitest";

import { paperStats } from "./paper-stats";

const count = (content: string) => paperStats([{ path: "main.tex", content }], "main.tex");

describe("paperStats", () => {
  it("counts what a reader reads", () => {
    const stats = count(String.raw`\documentclass[11pt]{article}
\usepackage{graphicx}
\title{A Short Title}
\newcommand{\eg}{for example this}
\begin{document}
\maketitle
\section{First Results}
We \textbf{really tested} it~\cite{smith2020, lee2021}, see Section~\ref{sec:a}. % not this
\end{document}
nor this`);
    expect(stats).toMatchObject({ wordsInText: 6, wordsInHeaders: 5, headers: 2, words: 11 });
  });

  it("leaves out formulas, code and tables' column letters, and counts the formulas", () => {
    const stats = count(String.raw`\begin{document}
If $x > 0$ then \(y\) costs \$5 or 10\%.
\[ a + b \]
\begin{equation*} E = mc^2 \end{equation*}
\begin{lstlisting}
print("hello world")
\end{lstlisting}
\begin{tabular}{lcc} one & two \\ three & 4 \end{tabular}
\end{document}`);
    expect(stats).toMatchObject({ wordsInText: 10, mathInlines: 2, mathDisplayed: 2 });
  });

  it("counts captions on their own, braces inside included", () => {
    const stats = count(
      String.raw`\begin{figure}[ht]\includegraphics[width=3cm]{a.png}\caption[Short]{Loss of \emph{our model} over time}\label{fig:a}\end{figure}`,
    );
    expect(stats).toMatchObject({ wordsInText: 0, wordsInCaptions: 6, figures: 1, words: 6 });
  });

  it("counts Vietnamese words", () => {
    expect(count("Đề tài này rất hay").words).toBe(5);
  });

  it("adds the files the main file includes and no others", () => {
    const files = [
      { path: "main.tex", content: "\\begin{document}Hello\\input{ch/one}\\end{document}" },
      { path: "ch/one.tex", content: "\\chapter{One}two words\\input{ch/two.tex}" },
      { path: "ch/two.tex", content: "more" },
      { path: "old-draft.tex", content: "many many words nobody reads" },
    ];
    expect(paperStats(files, "main.tex")).toMatchObject({ words: 5, headers: 1 });
    expect(paperStats(files, "gone.tex").words).toBe(0);
  });

  it("stays fast on text that never closes what it opens", () => {
    const hostile = ["\\begin{equation}", "$", "\\[", "\\caption{", "\\section{", "\\cite{"]
      .map((piece) => piece.repeat(5_000))
      .join("\n");
    const start = performance.now();
    count(hostile);
    expect(performance.now() - start).toBeLessThan(1500);
  });
});
