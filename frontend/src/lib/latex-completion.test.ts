import { describe, expect, it } from "vitest";

import {
  applyCompletion,
  completionContext,
  completionItems,
  createCompletionIndex,
  openEnvironments,
  type CompletionSource,
} from "./latex-completion";

/** "ab|c" → text "abc" with the caret at 2. */
function at(marked: string): [string, number] {
  const caret = marked.indexOf("|");
  return [marked.slice(0, caret) + marked.slice(caret + 1), caret];
}

const BIB = `@article{vaswani2017attention,
  author = {Vaswani, Ashish and Shazeer, Noam},
  title = {Attention Is All You {Need}},
  year = {2017}
}
@book{nguyen2020sach, author = {Nguyễn Văn An}, title = {Học máy}, year = {2020}}`;

const MAIN = String.raw`\newcommand{\ourmodel}{Edico}
\newtheorem{hypothesis}{Hypothesis}
\section{Related \emph{work}}
\label{sec:related}
% \label{sec:old}
\begin{figure}
\caption{Loss over time}
\label{fig:loss}
\end{figure}`;

const source: CompletionSource = {
  files: [
    { path: "main.tex", content: MAIN },
    { path: "sections/intro.tex", content: "" },
    { path: "refs.bib", content: BIB },
  ],
  activeFile: "main.tex",
  images: ["figures/loss.png"],
};

function offered(marked: string, from = source): string[] {
  const [text, caret] = at(marked);
  const context = completionContext(text, caret);
  if (!context) return [];
  return completionItems(context, text, from, createCompletionIndex()).map((item) => item.value);
}

function picked(marked: string, value: string) {
  const [text, caret] = at(marked);
  const edit = applyCompletion(text, completionContext(text, caret)!, { value, label: value });
  return {
    marked: `${edit.text.slice(0, edit.caret)}|${edit.text.slice(edit.caret)}`,
    reopen: edit.reopen,
  };
}

describe("completionContext", () => {
  it.each([
    ["\\sec|", "command", "sec"],
    ["\\cite{smi|", "citation", "smi"],
    ["\\citep[see][p. 3]{a, smi|}", "citation", "smi"],
    ["\\cref{fig:a,|}", "label", ""],
    ["\\begin{ite|", "environment", "ite"],
    ["\\end{|", "environmentEnd", ""],
    ["\\input{sec|", "texFile", "sec"],
    ["\\includegraphics[width=1cm]{fig|", "image", "fig"],
    ["50\\% of \\cite{x|", "citation", "x"],
  ])("%s", (marked, kind, query) => {
    expect(completionContext(...at(marked))).toMatchObject({ kind, query });
  });

  it.each([
    "plain text|",
    "\\\\alpha|",
    "% \\cite{x|",
    "\\cite{x}|",
    "\\textbf{wo|",
    "|",
    "\\bibliographystyle{pl|",
    "\\cite{a}\nnext|",
  ])("offers nothing for %s", (marked) => {
    expect(completionContext(...at(marked))).toBeNull();
  });
});

describe("completionItems", () => {
  it("finds a citation by key, author, title and without accents", () => {
    expect(offered("\\cite{vas|")).toEqual(["vaswani2017attention"]);
    expect(offered("\\cite{shazeer|")).toEqual([]);
    expect(offered("\\cite{all you need|")).toEqual(["vaswani2017attention"]);
    expect(offered("\\cite{hoc may|")).toEqual(["nguyen2020sach"]);
  });

  it("describes citations and labels", () => {
    const [text, caret] = at("\\cite{|");
    const items = completionItems(
      completionContext(text, caret)!,
      text,
      source,
      createCompletionIndex(),
    );
    expect(items.map((item) => item.detail)).toEqual([
      "Vaswani et al. · 2017 · Attention Is All You Need",
      "An · 2020 · Học máy",
    ]);
    const [refText, refCaret] = at("\\ref{|");
    expect(
      completionItems(
        completionContext(refText, refCaret)!,
        refText,
        source,
        createCompletionIndex(),
      ),
    ).toEqual([
      { value: "sec:related", label: "sec:related", detail: "Related \\emph{work}" },
      { value: "fig:loss", label: "fig:loss", detail: "Loss over time" },
    ]);
  });

  it("offers the paper's own commands and environments", () => {
    expect(offered("\\ourm|")).toEqual(["ourmodel"]);
    expect(offered("\\begin{hyp|")).toEqual(["hypothesis"]);
  });

  it("offers files, images and bibliographies of the project", () => {
    expect(offered("\\input{|")).toEqual(["sections/intro"]);
    expect(offered("\\includegraphics{lo|")).toEqual(["figures/loss.png"]);
    expect(offered("\\bibliography{|")).toEqual(["refs"]);
    expect(offered("\\addbibresource{|")).toEqual(["refs.bib"]);
  });

  it("stays out of the way of a command or name typed in full", () => {
    expect(offered("\\item|")).toEqual([]);
    expect(offered("\\ref{fig:loss|}")).toEqual([]);
  });

  it("reads a bibliography longer than one paste may be", () => {
    const content = Array.from({ length: 400 }, (_, i) => `@misc{key${i}, title={T}}`).join("\n");
    const files = [{ path: "big.bib", content }];
    expect(offered("\\cite{key399|", { ...source, files })).toEqual([]);
    expect(offered("\\cite{key39|", { ...source, files })).toHaveLength(11);
  });
});

describe("applyCompletion", () => {
  it.each([
    ["\\sect|", "section", "\\section{|}", false],
    ["\\ci|", "cite", "\\cite{|}", true],
    ["\\se|{Intro}", "section", "\\section|{Intro}", false],
    ["\\al|x", "alpha", "\\alpha|", false],
    ["\\cite{vas|", "k1", "\\cite{k1}|", false],
    ["\\cite{vas|}.", "k1", "\\cite{k1}|.", false],
    ["\\cite{a, v|}", "k1", "\\cite{a, k1}|", false],
    ["\\cite{v|x,b}", "k1", "\\cite{k1|,b}", false],
  ])("%s + %s", (before, value, after, reopen) => {
    expect(picked(before, value)).toEqual({ marked: after, reopen });
  });

  it("closes a new environment, keeping the indentation", () => {
    expect(picked("a\n  \\begin{item|}", "itemize").marked).toBe(
      "a\n  \\begin{itemize}\n    \\item |\n  \\end{itemize}",
    );
  });

  it("does not add a second \\end", () => {
    expect(picked("\\begin{equ|}\nx\n\\end{equation}", "equation").marked).toBe(
      "\\begin{equation}|\nx\n\\end{equation}",
    );
  });
});

describe("openEnvironments", () => {
  it("lists what is still open, innermost first", () => {
    const text = "\\begin{document}\\begin{figure}\\begin{center}\\end{center}% \\begin{x}\n";
    expect(openEnvironments(text, text.length)).toEqual(["figure", "document"]);
  });
});

it("stays fast on a large project and hostile text", () => {
  const files = [
    { path: "a.tex", content: "\\label{".repeat(40_000) },
    { path: "b.tex", content: "\\caption[".repeat(40_000) },
    { path: "c.tex", content: "\\bibitem[".repeat(40_000) },
    { path: "d.bib", content: BIB.repeat(2_000).replace(/2017attention/g, "x") },
  ];
  const started = performance.now();
  offered("\\cite{zzz|", { ...source, files });
  expect(performance.now() - started).toBeLessThan(2_000);
});
