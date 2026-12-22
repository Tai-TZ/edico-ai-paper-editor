import { describe, expect, it } from "vitest";

import {
  MAX_SEARCH_MATCHES,
  replaceInProject,
  searchProject,
  stepMatch,
  type FoundMatch,
} from "./project-search";

const loose = { caseSensitive: false, wholeWord: false };
const files = [
  { path: "main.tex", content: "The model.\nOur Model is a remodel." },
  { path: "intro.tex", content: "No match\n\nA model" },
];

describe("searchProject", () => {
  it("lists matches with their line and columns, in project order", () => {
    const result = searchProject(files, "model", loose);
    expect(result.files.map((f) => [f.path, f.matches.map((m) => [m.line, m.colStart])])).toEqual([
      [
        "main.tex",
        [
          [1, 4],
          [2, 4],
          [2, 17],
        ],
      ],
      ["intro.tex", [[3, 2]]],
    ]);
    expect(result.total).toBe(4);
  });

  it("matches case and whole words, Vietnamese letters included", () => {
    expect(searchProject(files, "Model", { ...loose, caseSensitive: true }).total).toBe(1);
    expect(searchProject(files, "model", { ...loose, wholeWord: true }).total).toBe(3);
    const vi = [{ path: "a.tex", content: "học hỏi, họ" }];
    expect(searchProject(vi, "họ", { ...loose, wholeWord: true }).total).toBe(1);
  });

  it("treats the query as text, not a pattern", () => {
    const tex = [{ path: "a.tex", content: "\\cite{a}[x]* (b) $1^2$ a-b/c" }];
    for (const query of ["\\cite{a}", "[x]*", "(b)", "$1^2$", "a-b/c", ".*"]) {
      expect(searchProject(tex, query, loose).total).toBe(query === ".*" ? 0 : 1);
    }
  });

  it("cuts long lines around the match", () => {
    const [file] = searchProject(
      [{ path: "a.tex", content: `${"x ".repeat(200)}needle${" y".repeat(200)}` }],
      "needle",
      loose,
    ).files;
    const match = file!.matches[0]!;
    expect(match.excerpt.slice(match.excerptStart, match.excerptEnd)).toBe("needle");
    expect(match.excerpt.length).toBeLessThan(130);
  });

  it("stops listing at the limit but still replaces everything", () => {
    const many = [{ path: "a.tex", content: "a\n".repeat(MAX_SEARCH_MATCHES + 5) }];
    expect(searchProject(many, "a", loose)).toMatchObject({
      total: MAX_SEARCH_MATCHES,
      truncated: true,
    });
    expect(replaceInProject(many, "a", "b", loose)[0]!.count).toBe(MAX_SEARCH_MATCHES + 5);
  });
});

describe("stepMatch", () => {
  const three = ["a.tex", "b.tex", "c.tex"].map((path) => ({ path, content: "x" }));
  const result = searchProject(three, "x", loose);

  it("starts in the open file and visits every file, whichever is open", () => {
    const visited: string[] = [];
    let current: { path: string; start: number } | null = null;
    for (let i = 0; i < 4; i += 1) {
      const next: FoundMatch = stepMatch(result, current, 1, current?.path ?? "b.tex")!;
      visited.push(next.path);
      current = { path: next.path, start: next.match.start };
    }
    expect(visited).toEqual(["b.tex", "c.tex", "a.tex", "b.tex"]);
  });

  it("goes back, wrapping, and has nowhere to go without matches", () => {
    expect(stepMatch(result, { path: "a.tex", start: 0 }, -1, "a.tex")!.path).toBe("c.tex");
    expect(stepMatch(searchProject(three, "y", loose), null, 1, "a.tex")).toBeNull();
  });
});

describe("replaceInProject", () => {
  it("returns only changed files and inserts the replacement as typed", () => {
    expect(replaceInProject(files, "a model", "$& $1", loose)).toEqual([
      { path: "intro.tex", before: files[1]!.content, after: "No match\n\n$& $1", count: 1 },
    ]);
    expect(replaceInProject(files, "", "x", loose)).toEqual([]);
  });
});
