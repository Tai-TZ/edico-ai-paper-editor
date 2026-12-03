import { describe, expect, it } from "vitest";

import { planSectionReorder, sectionRank } from "./section-reorder";

const none = () => null;

function apply(main: string, plan: NonNullable<ReturnType<typeof planSectionReorder>>) {
  return main.slice(0, plan.start) + plan.replacementText + main.slice(plan.end);
}

describe("sectionRank", () => {
  it("recognises IMRaD groups in English and Vietnamese", () => {
    expect(sectionRank("Materials and Methods")).toBe(3);
    expect(sectionRank("Kết quả")).toBe(4);
    expect(sectionRank("Bàn luận")).toBe(5);
    expect(sectionRank("A Case Study")).toBeNull();
  });
});

describe("planSectionReorder", () => {
  const paper = [
    "\\documentclass{article}",
    "\\begin{document}",
    "\\maketitle",
    "\\begin{abstract}A.\\end{abstract}",
    "\\section{Introduction}",
    "Intro text.",
    "\\section{Results}\\label{sec:res}",
    "Results text.",
    "\\subsection{Ablation}",
    "More results.",
    "\\section{Methods}",
    "Method text.",
    "\\section{A Case Study}",
    "Case text.",
    "\\section{Conclusion}",
    "Done.",
    "\\bibliography{refs}",
    "\\end{document}",
    "",
  ].join("\n");

  it("moves Methods before Results and keeps untitled groups with their neighbour", () => {
    const plan = planSectionReorder(paper, none)!;
    expect(plan.order).toEqual([
      "Introduction",
      "Methods",
      "A Case Study",
      "Results",
      "Conclusion",
    ]);
    const out = apply(paper, plan);
    expect(out.indexOf("\\section{Methods}")).toBeLessThan(out.indexOf("\\section{Results}"));
    // Subsections and labels move with their section; front and back matter stay put.
    expect(out).toContain(
      "\\section{Results}\\label{sec:res}\nResults text.\n\\subsection{Ablation}",
    );
    expect(out.startsWith("\\documentclass{article}\n\\begin{document}\n\\maketitle")).toBe(true);
    expect(out.endsWith("Done.\n\\bibliography{refs}\n\\end{document}\n")).toBe(true);
    // Nothing is lost or rewritten.
    expect([...out].sort().join("")).toBe([...paper].sort().join(""));
  });

  it("returns null when the order is already IMRaD", () => {
    const ordered = paper
      .replace("\\section{Results}\\label{sec:res}", "\\section{TMP}")
      .replace("\\section{Methods}", "\\section{Results}")
      .replace("\\section{TMP}", "\\section{Methods}");
    expect(planSectionReorder(ordered, none)).toBeNull();
    expect(planSectionReorder("no document here", none)).toBeNull();
  });

  it("orders \\input lines by the first section of each file and ignores comments", () => {
    const main = [
      "\\begin{document}",
      "\\input{sections/results}",
      "% \\input{sections/old}",
      "\\input{sections/method}",
      "\\end{document}",
    ].join("\n");
    const files: Record<string, string> = {
      "sections/results": "\\section{Results}\n",
      "sections/method": "\\section{Methodology}\n",
    };
    const plan = planSectionReorder(main, (name) => files[name] ?? null)!;
    expect(plan.order).toEqual(["Methodology", "Results"]);
    expect(apply(main, plan)).toBe(
      [
        "\\begin{document}",
        "\\input{sections/method}",
        "\\input{sections/results}",
        "% \\input{sections/old}",
        "\\end{document}",
      ].join("\n"),
    );
  });
});
