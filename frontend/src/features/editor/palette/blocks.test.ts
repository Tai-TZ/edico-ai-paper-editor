import { describe, expect, it } from "vitest";

import { getChatSlashCommands } from "@/lib/chat-commands-i18n";
import { indexPaper, mapBlocks, resultBlocks, type PaletteBlock } from "./blocks";
import { PALETTE_TOOLS } from "./tools";

const names = (blocks: PaletteBlock[]) => blocks.map((block) => block.id);
const toolsOf = (blocks: PaletteBlock[], id: string) =>
  blocks
    .find((block) => block.id === id)
    ?.rows.map((row) => (row.kind === "tool" ? row.id : row.kind));

const paper = indexPaper(
  [
    {
      path: "main.tex",
      content:
        "\\begin{abstract}x\\end{abstract}\n\\section{Introduction}\n\n\\section{Related Work}",
    },
    { path: "chapters/method.tex", content: "\n\\section{Method}\n\\subsection{Participants}" },
    { path: "refs.bib", content: "@article{a, title={\\section{Not a section}}}" },
  ],
  ["figures/method-overview.png"],
);

describe("the map, before anything is typed", () => {
  it("starts with next steps, then what one wants to do, then the way to everything", () => {
    const blocks = mapBlocks({ recent: [], next: ["firstPaper"], all: false });
    expect(names(blocks)).toEqual(["next", "write", "check", "find", "submit", "more"]);
    expect(toolsOf(blocks, "more")).toEqual(["all"]);
  });

  it("puts recent choices first", () => {
    const blocks = mapBlocks({ recent: ["share", "save"], next: ["compile"], all: false });
    expect(names(blocks).slice(0, 2)).toEqual(["recent", "next"]);
    expect(toolsOf(blocks, "recent")).toEqual(["share", "save"]);
  });

  it("shows every tool once when asked for all of them", () => {
    const blocks = mapBlocks({ recent: ["share"], next: ["compile"], all: true });
    expect(names(blocks)).toEqual(["write", "check", "find", "submit", "learn"]);
    const shown = blocks.flatMap((block) => toolsOf([block], block.id) ?? []);
    expect(shown.sort()).toEqual(PALETTE_TOOLS.map((tool) => tool.id).sort());
  });
});

describe("results", () => {
  it("groups by kind, the best match first", () => {
    const { blocks, exact } = resultBlocks("introduction", paper);
    expect(exact).toBe(true);
    expect(names(blocks)[0]).toBe("sections");
    expect(blocks[0]?.rows).toEqual([
      { kind: "section", label: "Introduction", file: "main.tex", line: 2 },
    ]);
    expect(names(resultBlocks("reference", paper).blocks)[0]).toBe("tools");
  });

  it("finds the sections of every file, and the abstract in both languages", () => {
    expect(resultBlocks("participants", paper).blocks[0]?.rows[0]).toEqual({
      kind: "section",
      label: "Participants",
      file: "chapters/method.tex",
      line: 3,
    });
    for (const typed of ["abstract", "tom tat"]) {
      expect(resultBlocks(typed, paper).blocks.flatMap((block) => block.rows)).toContainEqual({
        kind: "section",
        label: "Abstract",
        file: "main.tex",
        line: 1,
      });
    }
    expect(names(resultBlocks("not a section", paper).blocks)).not.toContain("sections");
  });

  it("finds files and images by any part of their path", () => {
    const files = (query: string) =>
      resultBlocks(query, paper).blocks.find((block) => block.id === "files")?.rows;
    expect(files("bib")).toEqual([{ kind: "file", path: "refs.bib" }]);
    expect(files("overview")).toEqual([{ kind: "file", path: "figures/method-overview.png" }]);
    expect(files("chapters")).toEqual([{ kind: "file", path: "chapters/method.tex" }]);
  });

  it("always offers to look for the text itself, and asks Dico when no tool fits", () => {
    const rest = (query: string) => resultBlocks(query, paper).blocks.at(-1);
    expect(rest("compile")).toEqual({ id: "more", rows: [{ kind: "search", query: "compile" }] });
    expect(resultBlocks(" plagiarism ", paper)).toEqual({
      exact: false,
      blocks: [
        {
          id: "more",
          rows: [
            { kind: "search", query: "plagiarism" },
            { kind: "ask", query: "plagiarism" },
          ],
        },
      ],
    });
  });

  it("lists only the chat commands after a slash", () => {
    const { blocks, exact } = resultBlocks("/", paper);
    expect(exact).toBe(true);
    expect(names(blocks)).toEqual(["commands"]);
    expect(blocks[0]?.rows).toHaveLength(getChatSlashCommands("en").length);
  });

  it("stays short and quick for a very long paper", () => {
    const content = Array.from({ length: 5000 }, (_, i) => `\\section{Result ${i}}`).join("\n");
    const thesis = indexPaper([{ path: "main.tex", content }], []);
    const started = performance.now();
    const { blocks } = resultBlocks("result", thesis);
    expect(performance.now() - started).toBeLessThan(500);
    for (const block of blocks) expect(block.rows.length).toBeLessThanOrEqual(12);
  });
});
