import { describe, expect, it } from "vitest";

import { planSectionSkeleton, sectionSkeleton } from "./structure-skeleton";

const TODO = "write this section.";

function apply(doc: string, plan: ReturnType<typeof planSectionSkeleton>): string {
  expect(plan).not.toBeNull();
  return doc.replace(plan!.originalText, plan!.replacementText);
}

describe("planSectionSkeleton", () => {
  it("puts a missing Methods section before Results", () => {
    const doc =
      "\\begin{document}\n\\section{Introduction}\nA.\n\\section{Results}\nB.\n\\end{document}";
    const out = apply(doc, planSectionSkeleton(doc, "Methods", TODO));
    expect(out.indexOf("\\section{Methods}")).toBeGreaterThan(
      out.indexOf("\\section{Introduction}"),
    );
    expect(out.indexOf("\\section{Methods}")).toBeLessThan(out.indexOf("\\section{Results}"));
    expect(out).toContain("\\label{sec:methods}\n% TODO: write this section.");
  });

  it("recognises Vietnamese headings as later sections", () => {
    const doc = "\\section{Giới thiệu}\nA.\n\\section{Kết quả}\nB.\n\\end{document}";
    const out = apply(doc, planSectionSkeleton(doc, "Methods", TODO));
    expect(out.indexOf("\\section{Methods}")).toBeLessThan(out.indexOf("\\section{Kết quả}"));
  });

  it("falls back to before the bibliography when no later section exists", () => {
    const doc = "\\section{Introduction}\nA.\n\\bibliography{refs}\n\\end{document}";
    const out = apply(doc, planSectionSkeleton(doc, "Conclusion", TODO));
    expect(out).toContain(`${sectionSkeleton("Conclusion", TODO)}\\bibliography{refs}`);
  });

  it("adds an abstract environment after \\maketitle", () => {
    const doc = "\\begin{document}\n\\maketitle\n\\section{Introduction}\n\\end{document}";
    const out = apply(doc, planSectionSkeleton(doc, "Abstract", TODO));
    expect(out).toContain(
      "\\maketitle\n\n\\begin{abstract}\n% TODO: write this section.\n\\end{abstract}",
    );
  });

  it("skips commented-out headings as anchors", () => {
    const doc = "% \\section{Results}\n\\section{Introduction}\n\\end{document}";
    const plan = planSectionSkeleton(doc, "Methods", TODO)!;
    expect(plan.originalText).toBe("\\end{document}");
  });

  it("returns null for unknown sections or documents without an anchor", () => {
    expect(planSectionSkeleton("\\end{document}", "Appendix Z", TODO)).toBeNull();
    expect(planSectionSkeleton("just text", "Methods", TODO)).toBeNull();
    expect(planSectionSkeleton("just text", "Abstract", TODO)).toBeNull();
  });
});
