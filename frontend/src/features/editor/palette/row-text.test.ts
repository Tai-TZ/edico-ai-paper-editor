import { describe, expect, it } from "vitest";

import { paletteListCopy } from "@/lib/palette-tools-i18n";
import { rowText } from "./row-text";
import { PALETTE_TOOLS, type Available } from "./tools";

const ready: Available = {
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
const text = (row: Parameters<typeof rowText>[0], available = ready, mac = false) =>
  rowText(row, { locale: "en", available, mac });

describe("rowText", () => {
  it("says of every tool what it does and where it is, in both languages", () => {
    for (const locale of ["en", "vi"] as const) {
      for (const { id } of PALETTE_TOOLS) {
        const row = rowText({ kind: "tool", id }, { locale, available: ready, mac: false });
        expect(row.title, id).toBeTruthy();
        expect(row.text, id).toBeTruthy();
        expect(row.where, id).toBeTruthy();
        expect(row.need, id).toBeUndefined();
      }
    }
  });

  it("shows the shortcut of the system, else the name on the tab, command or button", () => {
    expect(text({ kind: "tool", id: "findReplace" }).where).toBe("Ctrl+F");
    expect(text({ kind: "tool", id: "findReplace" }, ready, true).where).toBe("⌘F");
    expect(text({ kind: "tool", id: "preflight" }).where).toBe("Preflight");
    expect(text({ kind: "tool", id: "askLiterature" }).where).toBe("/ask");
    expect(text({ kind: "tool", id: "firstPaper" }).where).toBe("New tab");
    expect(text({ kind: "tool", id: "insertTable" }).where).toBe("Toolbar");
  });

  it("says what a tool still needs", () => {
    const needs = paletteListCopy("en").needs;
    expect(text({ kind: "tool", id: "quickEdit" }, { ...ready, selection: false }).need).toBe(
      needs.selection,
    );
    expect(text({ kind: "ask", query: "margins" }, { ...ready, model: false }).need).toBe(
      needs.model,
    );
  });

  it("shows a section with its place, like a contents page", () => {
    expect(text({ kind: "section", label: "Method", file: "main.tex", line: 42 })).toEqual({
      title: "Method",
      where: "main.tex, line 42",
    });
    expect(text({ kind: "file", path: "refs.bib" })).toEqual({ title: "refs.bib" });
  });
});
