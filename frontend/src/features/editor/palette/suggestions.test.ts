import { describe, expect, it } from "vitest";

import { nextSteps, paperStage } from "./suggestions";
import { PALETTE_TOOLS, unmetNeed, type Available, type PaletteTool } from "./tools";

const everything: Available = {
  edit: true,
  source: true,
  caret: true,
  selection: true,
  model: true,
  compileError: true,
  undo: true,
  redo: true,
  pdf: true,
  shared: true,
  comment: true,
};
/** An owner who has compiled, and has not clicked in the text yet. */
const usual: Available = {
  ...everything,
  caret: false,
  selection: false,
  compileError: false,
  shared: false,
  comment: false,
};

const paper = (body: string) => `\\documentclass{article}\\begin{document}${body}\\end{document}`;
const prose = "Sleep improves memory in young adults. ".repeat(60);

describe("unmetNeed", () => {
  const tool = (needs?: PaletteTool["needs"]) => ({ needs });

  it("names the first thing that is missing", () => {
    const viewer = { ...usual, edit: false };
    expect(unmetNeed(tool(["edit", "selection"]), viewer)).toBe("edit");
    expect(unmetNeed(tool(["edit", "selection"]), usual)).toBe("selection");
  });

  it("is empty when the tool can be used", () => {
    expect(unmetNeed(tool(["edit"]), usual)).toBeUndefined();
    expect(unmetNeed(tool(), { ...usual, edit: false })).toBeUndefined();
  });
});

describe("paperStage", () => {
  it("puts what stands in the way first, then what the person is doing", () => {
    expect(paperStage([paper("")], everything)).toBe("error");
    expect(paperStage([paper("")], { ...everything, compileError: false })).toBe("selection");
  });

  it("follows the paper from an empty page to a draft", () => {
    expect(paperStage([paper("\\section{Introduction}")], usual)).toBe("blank");
    expect(paperStage([paper(prose)], usual)).toBe("uncited");
    expect(paperStage([paper(`${prose}\\citep{walker2017}`)], { ...usual, pdf: false })).toBe(
      "uncompiled",
    );
    expect(paperStage([paper(`${prose}\\citep{walker2017}`)], usual)).toBe("draft");
  });

  it("counts the chapters a main file only includes", () => {
    const main = paper("\\input{chapters/one}");
    expect(paperStage([main, `\\section{One} ${prose} \\cite{a}`], usual)).toBe("draft");
    expect(paperStage([main], usual)).toBe("blank");
  });

  it("takes a template's sample text for an empty page", () => {
    const template = paper(`Replace these placeholder lines. % TODO: write\n${prose}\\cite{a}`);
    expect(paperStage([template], usual)).toBe("blank");
  });
});

describe("nextSteps", () => {
  it("offers three tools for every stage, all usable now", () => {
    const viewer: Available = { ...usual, edit: false, model: false, undo: false, redo: false };
    const byId = new Map<string, PaletteTool>(PALETTE_TOOLS.map((tool) => [tool.id, tool]));
    for (const available of [usual, viewer]) {
      for (const stage of [
        "error",
        "selection",
        "blank",
        "uncited",
        "uncompiled",
        "draft",
      ] as const) {
        const met = {
          ...available,
          selection: stage === "selection",
          compileError: stage === "error",
        };
        const steps = nextSteps(stage, met);
        expect(new Set(steps).size, stage).toBe(3);
        for (const id of steps)
          expect(unmetNeed(byId.get(id)!, met), `${stage} ${id}`).toBeUndefined();
      }
    }
  });

  it("answers the stage", () => {
    expect(nextSteps("error", everything)[0]).toBe("fixCompile");
    expect(nextSteps("selection", everything)[0]).toBe("quickEdit");
    expect(nextSteps("blank", usual)[0]).toBe("firstPaper");
    expect(nextSteps("uncited", usual)[0]).toBe("addReference");
    expect(nextSteps("uncompiled", { ...usual, pdf: false })[0]).toBe("compile");
    expect(nextSteps("draft", usual)).toContain("preflight");
  });
});
