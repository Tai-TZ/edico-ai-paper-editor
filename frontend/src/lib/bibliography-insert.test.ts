import { describe, expect, it } from "vitest";

import { planBibliographyEdit } from "./bibliography-insert";

const BLOCK = "\\begin{thebibliography}{9}\n\\bibitem{a} A.\n\\end{thebibliography}";

describe("planBibliographyEdit", () => {
  it("replaces an existing thebibliography environment", () => {
    const doc =
      "Text.\n\\begin{thebibliography}{1}\n\\bibitem{old} Old.\n\\end{thebibliography}\n\\end{document}";
    const plan = planBibliographyEdit(doc, BLOCK);
    expect(plan?.mode).toBe("replace_environment");
    expect(plan?.originalText).toBe(
      "\\begin{thebibliography}{1}\n\\bibitem{old} Old.\n\\end{thebibliography}",
    );
    expect(doc.replace(plan!.originalText, plan!.replacementText)).toContain("\\bibitem{a} A.");
  });

  it("comments out BibTeX commands and adds the block after them", () => {
    const doc = "Text.\n\\bibliographystyle{plain}\n\\bibliography{refs}\n\\end{document}";
    const plan = planBibliographyEdit(doc, BLOCK)!;
    expect(plan.mode).toBe("replace_bibtex");
    expect(plan.originalText).toBe("\\bibliographystyle{plain}\n\\bibliography{refs}");
    expect(plan.replacementText).toBe(
      `% \\bibliographystyle{plain}\n% \\bibliography{refs}\n${BLOCK}`,
    );
  });

  it("handles biblatex printbibliography", () => {
    const plan = planBibliographyEdit("x\n\\printbibliography[heading=bibintoc]\n", BLOCK)!;
    expect(plan.mode).toBe("replace_bibtex");
    expect(plan.originalText).toBe("\\printbibliography[heading=bibintoc]");
  });

  it("ignores commented-out commands", () => {
    const doc = "% \\bibliography{old}\nText.\n\\end{document}";
    const plan = planBibliographyEdit(doc, BLOCK)!;
    expect(plan.mode).toBe("append");
    expect(plan.replacementText).toBe(`${BLOCK}\n\n\\end{document}`);
  });

  it("returns null without an anchor or a block", () => {
    expect(planBibliographyEdit("just a fragment", BLOCK)).toBeNull();
    expect(planBibliographyEdit("\\end{document}", "  ")).toBeNull();
  });
});

describe("planBibliographyEdit on hostile input", () => {
  it("stays fast on long unclosed commands and whitespace", () => {
    const start = performance.now();
    planBibliographyEdit("\\begin{thebibliography}".repeat(20_000), BLOCK);
    planBibliographyEdit(`\\bibliographystyle{x}${" ".repeat(50_000)}`, BLOCK);
    planBibliographyEdit(`\\bibliography{${"a".repeat(50_000)}`, BLOCK);
    expect(performance.now() - start).toBeLessThan(1000);
  });
});
