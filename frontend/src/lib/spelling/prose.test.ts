import { describe, expect, it } from "vitest";

import { proseParagraphs } from "./prose";

const wordsOf = (source: string) =>
  proseParagraphs(source)
    .map((paragraph) => paragraph.map(({ text }) => text).join(" "))
    .join(" | ");

describe("proseParagraphs", () => {
  it.each([
    ["plain text", "We train a model. It works.", "We train a model It works"],
    ["paragraphs", "One here.\n\nTwo there.", "One here | Two there"],
    ["a comment", "Seen % not seen\nagain", "Seen again"],
    ["a percent sign", "About 5\\% better", "About better"],
    ["inline math", "Let $x_i = alpha$ be \\(beta\\) small", "Let be small"],
    ["a dollar sign alone", "Costs \\$5 or $ more words here", "Costs or more words here"],
    ["display math", "So \\[ foo = bar \\] and $$ foo $$ hold", "So and hold"],
    ["an equation", "If\n\\begin{align*}\n a &= foo\n\\end{align*}\nthen", "If then"],
    ["code", "Run \\verb|fooo bar| and \\texttt{fooo} now", "Run and now"],
    ["a listing", "See\n\\begin{lstlisting}\nfooo\n\\end{lstlisting}\nthis", "See this"],
    ["keys", "As \\citep[see][p.~3]{smith2020} and \\autoref{fig:abc} show", "As and show"],
    ["a link", "The \\href{https://a.org/xyz}{project page} is up", "The project page is up"],
    ["an address", "At https://exmple.org/abc or a@bcd.org now", "At or now"],
    ["file names and short forms", "Open main.tex, e.g. now", "Open now"],
    ["names in code", "The my\\_modul name and the snake_case one", "The name and the one"],
    ["numbers", "In 2020 the COVID-19 and GPT4 models", "In the and models"],
    ["styles", "A \\textbf{bold} and \\emph{very soft} word", "A bold and very soft word"],
    ["an unknown command", "By \\mymodel{abcx} and \\note{two words}", "By and two words"],
    ["colours", "A \\textcolor{redd}{red word}", "A red word"],
    ["accents in commands", 'By Schr\\"odinger and Erd\\H{o}s and S\\o ren too', "By and and too"],
    ["a letter in braces", "The \\textbf{C}onvolutional net", "The C net"],
    [
      "hyphens and slashes",
      "A pre-trained and/or state-of-the-art",
      "A pre trained and or state of the art",
    ],
    ["apostrophes", "The model's ``quoted'' don't", "The model's quoted don't"],
    ["a table", "\\begin{tabular}{lcr}\nName & Score \\\\[2pt]\n\\end{tabular}", "Name Score"],
    [
      "places of a float",
      "\\begin{figure}[htbp]\n\\caption{A small cat}\n\\end{figure}",
      "A small cat",
    ],
    ["definitions", "\\newcommand{\\abc}[1]{fooo #1}\\def\\x#1{barr} text", "text"],
    ["Vietnamese", "Mô hình học sâu đạt kết quả tốt.", "Mô hình học sâu đạt kết quả tốt"],
  ])("reads %s", (_, source, expected) => {
    expect(wordsOf(source)).toBe(expected);
  });

  it("skips the preamble but for the title", () => {
    const source =
      "\\documentclass{article}\n\\usepackage{foo}\n\\title{My Papper}\nwords\n\\begin{document}\nText.\n\\end{document}";
    expect(wordsOf(source)).toBe("My Papper | Text");
    const [title] = proseParagraphs(source);
    expect(source.slice(title![1]!.start, title![1]!.end)).toBe("Papper");
  });

  it("gives the place of each word", () => {
    const source = "Một \\textbf{ví dụ} nhỏ: pre-trained.";
    for (const { text, start, end } of proseParagraphs(source).flat()) {
      expect(source.slice(start, end)).toBe(text);
    }
  });

  it("knows where a sentence starts", () => {
    const firsts = (source: string) =>
      proseParagraphs(source)
        .flat()
        .filter(({ first }) => first)
        .map(({ text }) => text);
    expect(firsts("One two. Three by Smith et al. Four? Five")).toEqual(["One", "Three", "Five"]);
    expect(firsts("\\section{Related Work} One two")).toEqual(["Related", "Work", "One"]);
    expect(firsts("\\begin{itemize}\n\\item One two\n\\item Three\n\\end{itemize}")).toEqual([
      "One",
      "Three",
    ]);
  });

  it("reads a long source in little time", () => {
    const hostile = [
      "{".repeat(50_000),
      "\\foo{".repeat(20_000),
      "$".repeat(50_001),
      "[".repeat(50_000),
    ];
    for (const source of hostile) {
      const from = performance.now();
      proseParagraphs(source);
      expect(performance.now() - from).toBeLessThan(1500);
    }
  });
});
