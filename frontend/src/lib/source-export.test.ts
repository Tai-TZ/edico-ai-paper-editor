import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";

import {
  bblPathFor,
  buildSourceZip,
  commentStart,
  sourceZipFilename,
  stripLatexComments,
} from "./source-export";

describe("commentStart", () => {
  it("finds the first unescaped percent", () => {
    expect(commentStart("a % b")).toBe(2);
    expect(commentStart("50\\% of runs % note")).toBe(13);
    expect(commentStart("\\\\% after a line break")).toBe(2);
    expect(commentStart("no comment")).toBe(-1);
  });

  it("ignores percent signs inside url arguments", () => {
    expect(commentStart("\\url{https://x.org/a%20b} % real")).toBe(26);
    expect(commentStart("\\href{https://x.org/%7Euser}{site}")).toBe(-1);
  });
});

describe("stripLatexComments", () => {
  it("drops comment-only lines and keeps the percent of trailing comments", () => {
    const src = "% header\nText here % TODO fix\nMore%\n  % indented note\nEnd";
    expect(stripLatexComments(src)).toBe("Text here %\nMore%\nEnd");
  });

  it("leaves verbatim environments untouched", () => {
    const src = "\\begin{verbatim}\n% kept\n\\end{verbatim}\n% gone";
    expect(stripLatexComments(src)).toBe("\\begin{verbatim}\n% kept\n\\end{verbatim}");
  });

  it("does not open a verbatim block from a commented-out begin", () => {
    expect(stripLatexComments("% \\begin{verbatim}\n% gone\nx")).toBe("x");
  });
});

describe("buildSourceZip", () => {
  const files = [
    { path: "main.tex", content: "\\documentclass{article}\n% secret note\nHi\n" },
    { path: "refs.bib", content: "% bib comment stays\n@a{b,}\n" },
    { path: "../escape.tex", content: "x" },
  ];
  const assets = [
    { name: "figs/plot.png", mimeType: "image/png", dataUrl: "data:image/png;base64,iVBORw==" },
  ];

  it("zips files and assets, stripping comments from .tex only", () => {
    const zip = unzipSync(buildSourceZip(files, assets, { stripComments: true }));
    expect(Object.keys(zip).sort()).toEqual(["figs/plot.png", "main.tex", "refs.bib"]);
    expect(strFromU8(zip["main.tex"])).toBe("\\documentclass{article}\nHi\n");
    expect(strFromU8(zip["refs.bib"])).toContain("% bib comment stays");
    expect(Array.from(zip["figs/plot.png"])).toEqual([0x89, 0x50, 0x4e, 0x47]);
  });

  it("keeps comments when not asked to strip them", () => {
    const zip = unzipSync(buildSourceZip(files, [], { stripComments: false }));
    expect(strFromU8(zip["main.tex"])).toContain("% secret note");
  });
});

describe("sourceZipFilename", () => {
  it("slugs the project name", () => {
    expect(sourceZipFilename("Mô hình: Attention v2!")).toBe("mo-hinh-attention-v2-source.zip");
    expect(sourceZipFilename("***")).toBe("paper-source.zip");
  });
});

describe("compiled .bbl for arXiv", () => {
  it("is named after the main file and added unless the project has one", () => {
    expect(bblPathFor("main.tex")).toBe("main.bbl");
    expect(bblPathFor("paper/Thesis.LaTeX")).toBe("paper/Thesis.bbl");
    const files = [{ path: "main.tex", content: "x" }];
    const extra = [{ path: "main.bbl", content: "\\begin{thebibliography}{1}" }];
    const zip = unzipSync(buildSourceZip(files, [], { stripComments: false, extraFiles: extra }));
    expect(strFromU8(zip["main.bbl"]!)).toBe("\\begin{thebibliography}{1}");
    const own = [...files, { path: "main.bbl", content: "mine" }];
    const kept = unzipSync(buildSourceZip(own, [], { stripComments: false, extraFiles: extra }));
    expect(strFromU8(kept["main.bbl"]!)).toBe("mine");
  });
});
