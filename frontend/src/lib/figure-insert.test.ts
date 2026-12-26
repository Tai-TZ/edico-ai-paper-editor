import { describe, expect, it } from "vitest";

import { figurePlace, insertFigures, newFigurePaths } from "./figure-insert";

const unmarked = (text: string) => text.split("|").join("");

/** `|` marks the cursor, before and after. */
function insert(marked: string, ...paths: string[]): string | null {
  const [left = "", right = ""] = marked.split("|");
  const place = figurePlace(left + right, left.length);
  if (!place) return null;
  const figures = (paths.length ? paths : ["figures/plot.png"]).map((path) => ({ path, scale: 1 }));
  const { latex, caret } = insertFigures(left + right, place, figures);
  return `${latex.slice(0, caret)}|${latex.slice(caret)}`;
}

const figure = (name = "plot", caption = "") =>
  [
    "\\begin{figure}[htbp]",
    "  \\centering",
    `  \\includegraphics[width=\\linewidth]{figures/${name}.png}`,
    `  \\caption{${caption}}`,
    `  \\label{fig:${name}}`,
    "\\end{figure}",
  ].join("\n");

const PLOT = figure("plot", "|");

describe("where a figure goes", () => {
  it("goes below the paragraph of the cursor and never splits it", () => {
    expect(insert("One |sentence.\n\nNext.")).toBe(`One sentence.\n\n${PLOT}\n\nNext.`);
    expect(insert("A |paragraph\non two lines.\n\nNext.")).toBe(
      `A paragraph\non two lines.\n\n${PLOT}\n\nNext.`,
    );
    expect(insert("Text|\n\\section{Next}")).toBe(`Text\n\n${PLOT}\n\n\\section{Next}`);
    expect(insert("Text|")).toBe(`Text\n\n${PLOT}\n`);
  });

  it("takes an empty line, and keeps the paragraphs around it apart", () => {
    expect(insert("One.\n|\nTwo.")).toBe(`One.\n\n${PLOT}\n\nTwo.`);
    expect(insert("One.\n\n|\n\nTwo.")).toBe(`One.\n\n${PLOT}\n\nTwo.`);
    expect(insert("|")).toBe(`${PLOT}\n`);
  });

  it("leaves an equation in its paragraph", () => {
    const text = "We | have\n\\begin{equation}\n  x\n\\end{equation}\nwhere $x$ is one.";
    expect(insert(`${text}\n\nNext.`)).toBe(`${unmarked(text)}\n\n${PLOT}\n\nNext.`);
  });

  it.each([
    ["a list", "\\begin{itemize}|\n  \\item a\n\\end{itemize}"],
    [
      "a table",
      "\\begin{table}\n  \\begin{tabular}{l}\n    a| \\\\\n  \\end{tabular}\n\\end{table}",
    ],
    ["code", "\\begin{lstlisting}\na = 1 |\n\nb = 2\n\\end{lstlisting}"],
    ["an abstract", "\\begin{abstract}\nShort.|\n\\end{abstract}"],
    ["the authors", "\\author{A. Author|\\\\\n  Some University}"],
  ])("goes below %s", (_name, text) => {
    expect(insert(`${text}\n\nNext.`)).toBe(`${unmarked(text)}\n\n${PLOT}\n\nNext.`);
  });

  it("does not take a commented command for one", () => {
    const text = "% \\begin{itemize}\nHalf | is 50\\% of it.";
    expect(insert(text)).toBe(`${unmarked(text)}\n\n${PLOT}\n`);
  });

  it("stays inside the document", () => {
    const paper = (body: string) => `\\documentclass{article}\n\\begin{document}\n${body}`;
    expect(
      insert("\\documentclass{article}|\n\\begin{document}\nText\n\\end{document}"),
    ).toBeNull();
    expect(insert(paper("Text\n\\end{document}\n|"))).toBe(
      paper(`Text\n\n${PLOT}\n\n\\end{document}\n`),
    );
    expect(insert(paper("\\begin{itemize}\n\\item a|\n\\end{document}"))).toBe(
      paper(`\\begin{itemize}\n\\item a\n\n${PLOT}\n\n\\end{document}`),
    );
  });
});

describe("inside a figure", () => {
  const inFigure = (line: string) =>
    `\\begin{figure}[t]\n  \\centering\n${line}\n  \\caption{Two plots}\n\\end{figure}`;

  it("fills in the file name", () => {
    const named = inFigure("  \\includegraphics[width=\\linewidth]{figures/plot.png}|");
    for (const argument of ["{|}", "{old|.png}", "{|"]) {
      expect(insert(inFigure(`  \\includegraphics[width=\\linewidth]${argument}`))).toBe(named);
    }
    expect(insert(inFigure("  \\includegraphics[width=\\linewidth]{}|"))).toBe(named);
  });

  it("adds an image, not a figure in a figure", () => {
    const one = "  \\includegraphics{a.png}";
    expect(insert(inFigure(`${one}|`))).toBe(
      inFigure(`${one}\n  \\includegraphics[width=\\linewidth]{figures/plot.png}|`),
    );
  });
});

describe("below a figure", () => {
  it("goes the next image, from the caption of the last one", () => {
    expect(insert(figure("a", "|"))).toBe(`${figure("a")}\n\n${PLOT}\n`);
    expect(insert(`${figure("a", "Text")}|\n\nNext.`)).toBe(
      `${figure("a", "Text")}\n\n${PLOT}\n\nNext.`,
    );
  });

  it("but not between two parts of one", () => {
    const part = "  \\begin{subfigure}{0.5\\linewidth}\n    \\caption{A}\n  \\end{subfigure}";
    expect(insert(`\\begin{figure}\n${part}|\n\\end{figure}`)).toBe(
      `\\begin{figure}\n${part}\n  \\includegraphics[width=\\linewidth]{figures/plot.png}|\n\\end{figure}`,
    );
  });
});

describe("the text of a figure", () => {
  it("puts several images in figures of their own, with labels nobody else has", () => {
    const text = "See \\ref{fig:a}.\\label{fig:a}";
    expect(insert(`${text}|`, "figures/a.png", "figures/b.png")).toBe(
      `${text}\n\n${figure("a", "|").replace("{fig:a}", "{fig:a-2}")}\n\n${figure("b")}\n`,
    );
  });

  it("makes a tall image narrower and names the label without accents", () => {
    const { latex } = insertFigures("", figurePlace("", 0)!, [
      { path: "Biểu đồ 1.png", scale: 0.5 },
    ]);
    expect(latex).toContain("[width=0.5\\linewidth]{Biểu đồ 1.png}");
    expect(latex).toContain("\\label{fig:Bieu-do-1}");
  });
});

describe("names of new images", () => {
  it("are safe in LaTeX and take the place of nothing", () => {
    expect(newFigurePaths(["Biểu đồ (Đà Nẵng) 1.5.PNG"], [])).toEqual([
      "figures/Bieu-do-Da-Nang-1-5.png",
    ]);
    expect(newFigurePaths(["Plot.png", "plot.png"], ["main.tex", "old/plot.png"])).toEqual([
      "old/Plot-2.png",
      "old/plot-3.png",
    ]);
    expect(newFigurePaths(["%%%.jpg", "...png"], [])).toEqual([
      "figures/figure-1.jpg",
      "figures/figure-1.png",
    ]);
  });

  it("numbers what is pasted, which has no name", () => {
    expect(newFigurePaths(["image.png", "image.png"], ["figures/figure-1.png"])).toEqual([
      "figures/figure-2.png",
      "figures/figure-3.png",
    ]);
  });

  it("goes where most images are", () => {
    const images = ["logo.png", "img/a.png", "img/b.pdf", "sections/method.tex"];
    expect(newFigurePaths(["c.png"], images)).toEqual(["img/c.png"]);
    expect(newFigurePaths(["c.png"], ["logo.png"])).toEqual(["c.png"]);
  });
});
