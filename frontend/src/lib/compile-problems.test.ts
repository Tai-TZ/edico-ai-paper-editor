import { describe, expect, it } from "vitest";

import { MAX_PROBLEMS, locateProblems, parseCompileProblems } from "./compile-problems";

const LOG = String.raw`This is pdfTeX, Version 3.141592653 (preloaded format=pdflatex)
LaTeX Warning: Reference ${"`"}fig:first' on page 1 undefined on input line 9.
This is pdfTeX, Version 3.141592653 (preloaded format=pdflatex)
./main.tex:12: Undefined control sequence.
l.12 A \sectoin
               {Intro}
The control sequence at the end of the top line
./sections/method.tex:4: LaTeX Error: Environment align undefined.

See the LaTeX manual or LaTeX Companion for explanation.
 ...

l.4 \begin{align}

./main.tex:20: Undefined control sequence.
l.20 \toprule

! Missing $ inserted.
<inserted text>
                $
l.31 my_
        file
LaTeX Warning: Reference ${"`"}fig:loss' on page 2 undefined on input line 3.
LaTeX Warning: Reference ${"`"}fig:loss' on page 2 undefined on input line 3.
Package natbib Warning: Citation ${"`"}smith' on page 1 undefined on input line 99.
LaTeX Warning: Label ${"`"}sec:a' multiply defined.
! Emergency stop.
`;

describe("parseCompileProblems", () => {
  const problems = parseCompileProblems(LOG);

  it("reads errors, then warnings, from the last run only", () => {
    expect(problems.map((p) => [p.severity, p.code, p.file, p.line, p.subject])).toEqual([
      ["error", "undefinedCommand", "main.tex", 12, "\\sectoin"],
      ["error", "undefinedEnvironment", "sections/method.tex", 4, "align"],
      ["error", "undefinedCommand", "main.tex", 20, "\\toprule"],
      ["error", "missingMath", null, 31, ""],
      ["warning", "undefinedReference", null, 3, "fig:loss"],
      ["warning", "undefinedCitation", null, 99, "smith"],
      ["warning", "duplicateLabel", null, null, "sec:a"],
    ]);
  });

  it("suggests the spelling or the package", () => {
    expect(problems[0]!.didYouMean).toBe("section");
    expect(problems[1]!.packageName).toBe("amsmath");
    expect(problems[2]).toMatchObject({ packageName: "booktabs", didYouMean: undefined });
  });

  it.each([
    ["LaTeX Error: File `foo.sty' not found.", "missingPackageFile", "foo"],
    ["LaTeX Error: File `plot.png' not found.", "missingFile", "plot.png"],
    [
      "LaTeX Error: \\begin{itemize} on input line 3 ended by \\end{document}.",
      "mismatchedEnvironment",
      "itemize",
    ],
    ["Missing } inserted.", "unbalancedBraces", ""],
    ["LaTeX Error: \\mathbb allowed only in math mode.", "missingMath", ""],
    ["Paragraph ended before \\textbf  was complete.", "unfinishedArgument", ""],
    ["Misplaced alignment tab character &.", "alignmentTab", ""],
    ["Double subscript.", "doubleScript", ""],
    ["LaTeX Error: Unicode character ế (U+1EBF)", "unicodeCharacter", "ế"],
    ["LaTeX Error: Option clash for package xcolor.", "optionClash", "xcolor"],
    ["LaTeX Error: Command \\foo already defined.", "alreadyDefined", "foo"],
    ["LaTeX Error: Something new.", "other", ""],
  ])("recognises %s", (message, code, subject) => {
    expect(parseCompileProblems(`main.tex:3: ${message}`)[0]).toMatchObject({ code, subject });
  });

  it("returns nothing for a clean log and bounds a noisy one", () => {
    expect(parseCompileProblems("Output written on main.pdf (3 pages).")).toEqual([]);
    const noisy = Array.from({ length: 500 }, (_, i) => `main.tex:${i + 1}: Double subscript.`);
    expect(parseCompileProblems(noisy.join("\n"))).toHaveLength(MAX_PROBLEMS);
  });

  it("stays fast on a hostile log", () => {
    const started = performance.now();
    parseCompileProblems(`${"a.tex:".repeat(40_000)}\n${"! ".repeat(40_000)}`);
    parseCompileProblems("LaTeX Warning: Reference `".repeat(10_000));
    parseCompileProblems(`! Undefined control sequence.\nl.1 ${"\\a ".repeat(60_000)}`);
    expect(performance.now() - started).toBeLessThan(1_500);
  });
});

describe("locateProblems", () => {
  const files = [
    { path: "main.tex", content: "\\label{sec:a}\n\n\\input{sections/method}" },
    {
      path: "sections/method.tex",
      content: "a\nb\nsee \\cref{fig:x,fig:loss}\n\\citep[p.~2]{smith}",
    },
  ];
  const located = locateProblems(parseCompileProblems(LOG), files);

  it("finds the file a warning is about, and drops nothing", () => {
    expect(located.slice(4).map((p) => [p.file, p.line])).toEqual([
      ["sections/method.tex", 3],
      ["sections/method.tex", 4],
      ["main.tex", 1],
    ]);
  });

  it("does not guess the file of an error when there are several", () => {
    expect(located[3]!.file).toBeNull();
    const [only] = locateProblems(parseCompileProblems("! Double subscript.\nl.7 x"), [files[0]!]);
    expect(only).toMatchObject({ file: "main.tex", line: 7 });
  });
});
