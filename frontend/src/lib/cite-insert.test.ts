import { describe, expect, it } from "vitest";

import {
  citeTargetFromSelection,
  insertCitation,
  planCiteInsertion,
  preferredCiteCommand,
} from "./cite-insert";

describe("insertCitation", () => {
  it("puts the citation before the final punctuation", () => {
    expect(insertCitation("Attention changed the field.", "k")).toBe(
      "Attention changed the field~\\cite{k}.",
    );
    expect(insertCitation("as shown (Fig. 2).", "k", "citep")).toBe(
      "as shown (Fig. 2)~\\citep{k}.",
    );
    expect(insertCitation('called "attention".', "k")).toBe('called "attention"~\\cite{k}.');
    expect(insertCitation("No punctuation ", "k")).toBe("No punctuation~\\cite{k}");
  });

  it("extends a citation that already closes the sentence", () => {
    expect(insertCitation("Known result~\\cite{a, b}.", "k")).toBe("Known result~\\cite{a, b,k}.");
    expect(insertCitation("Known~\\citep[p.~3]{a}", "k")).toBe("Known~\\citep[p.~3]{a,k}");
    expect(insertCitation("Known~\\cite{k}.", "k")).toBe("Known~\\cite{k}.");
  });
});

describe("preferredCiteCommand", () => {
  it("follows the manuscript and ignores \\citet", () => {
    expect(preferredCiteCommand("\\citep{a} \\citep[see]{b} \\cite{c} \\citet{d} \\citet{e}")).toBe(
      "citep",
    );
    expect(preferredCiteCommand("no citations")).toBe("cite");
  });
});

describe("cite targets", () => {
  const content = "Intro para.\n\n  Graph networks work well.  \nNext line.\n\nOther para.";

  it("trims the selection and keeps its paragraph", () => {
    const start = content.indexOf("  Graph");
    const target = citeTargetFromSelection(content, "main.tex", start, start + 29);
    expect(target?.text).toBe("Graph networks work well.");
    expect(target?.context).toBe("  Graph networks work well.  \nNext line.");
    expect(citeTargetFromSelection(content, "main.tex", 3, 3)).toBeNull();
  });

  it("plans the edit and refuses when the text moved", () => {
    const start = content.indexOf("Graph");
    const target = citeTargetFromSelection(content, "main.tex", start, start + 25)!;
    expect(planCiteInsertion(content, target, "k", "cite")).toEqual({
      selectionStart: start,
      selectionEnd: start + 25,
      originalText: "Graph networks work well.",
      replacementText: "Graph networks work well~\\cite{k}.",
    });
    expect(planCiteInsertion(`X${content}`, target, "k", "cite")).toBeNull();
  });
});
