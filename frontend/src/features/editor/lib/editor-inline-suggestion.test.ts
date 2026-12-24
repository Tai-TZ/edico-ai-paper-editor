import { describe, expect, it } from "vitest";

import type { PendingEdit } from "../types";
import { toInlineSuggestion } from "./editor-inline-suggestion";

const bibEdit: PendingEdit = {
  id: "e1",
  file: "refs.bib",
  applyMode: "document",
  originalText: "@a{x,}",
  replacementText: "@a{x,}\n\n@b{y,}\n",
  flags: [],
};

describe("toInlineSuggestion", () => {
  it("does not draw an edit for another file over the active one", () => {
    expect(toInlineSuggestion([bibEdit], "e1", null, "main.tex", "main.tex")).toBeNull();
  });

  it("draws it once that file is active", () => {
    expect(toInlineSuggestion([bibEdit], "e1", null, "refs.bib", "main.tex")?.suggestion).toBe(
      bibEdit.replacementText,
    );
  });

  it("treats an edit with no file as one for the main file", () => {
    const edit = { ...bibEdit, file: "" };
    expect(toInlineSuggestion([edit], "e1", null, "main.tex", "main.tex")).not.toBeNull();
    expect(toInlineSuggestion([edit], "e1", null, "intro.tex", "main.tex")).toBeNull();
  });

  it("says when an edit replaces exactly its range", () => {
    const edit = { ...bibEdit, applyMode: "selection" as const, exact: true };
    expect(toInlineSuggestion([edit], "e1", null)?.exact).toBe(true);
  });

  it("keeps the old behaviour when no active file is given", () => {
    expect(toInlineSuggestion([bibEdit], "e1", null)).not.toBeNull();
  });
});
