import { describe, expect, it } from "vitest";

import { planRelatedWork, type TexFile } from "@/lib/related-work-insert";

const BODY = "Dense retrieval helps~\\cite{lee2023dense}.";

function applied(files: TexFile[], main = "main.tex") {
  const plan = planRelatedWork(files, main, BODY);
  if (!plan) return null;
  const content = files.find((f) => f.path === plan.file)!.content;
  return {
    ...plan,
    result: content.slice(0, plan.position) + plan.text + content.slice(plan.position),
  };
}

const paper = (body: string) => `\\begin{document}\n${body}\n\\end{document}\n`;

describe("planRelatedWork", () => {
  it("adds to the end of an existing section, subsections included", () => {
    const content = paper(
      "\\section{Introduction}\nHi.\n\n\\section{Background and Related Work}\nOld.\n\\subsection{More}\nText.\n\n\\section{Method}\nM.",
    );
    const out = applied([{ path: "main.tex", content }])!;
    expect(out.newSection).toBe(false);
    expect(out.result).toContain(`Old.\n\\subsection{More}\nText.\n\n${BODY}\n\n\\section{Method}`);
  });

  it("opens a new section after the Introduction", () => {
    const content = paper("\\section{Introduction}\nHi.\n\\section{Method}\nM.");
    const out = applied([{ path: "main.tex", content }])!;
    expect(out.newSection).toBe(true);
    expect(out.result).toContain(
      `Hi.\n\n\\section{Related Work}\n\\label{sec:related-work}\n\n${BODY}\n\n\\section{Method}`,
    );
  });

  it("follows \\input, names the section in the paper's language, and ignores unused files", () => {
    const files = [
      { path: "old.tex", content: "\\section{Related Work}\nUnused." },
      { path: "main.tex", content: paper("\\input{parts/intro}\n% \\input{old}\n\\input{m.tex}") },
      { path: "parts/intro.tex", content: "\\section{Giới thiệu}\nXin chào.\n" },
      { path: "m.tex", content: "\\section{Phương pháp}\n" },
    ];
    const out = applied(files)!;
    expect(out.file).toBe("parts/intro.tex");
    expect(out.result).toContain("Xin chào.\n\n\\section{Nghiên cứu liên quan}");
  });

  it("falls back to just before the bibliography, and to nothing without a document", () => {
    const content = paper("% \\bibliography{no}\nText.\n\\bibliography{refs}");
    expect(applied([{ path: "main.tex", content }])!.result).toContain(
      `${BODY}\n\n\\bibliography{refs}`,
    );
    expect(applied([{ path: "main.tex", content: "Just notes." }])).toBeNull();
    expect(applied([], "main.tex")).toBeNull();
  });

  it("does not repeat a label the paper already has", () => {
    const content = paper("\\section{Introduction}\nSee \\label{sec:related-work}.");
    expect(applied([{ path: "main.tex", content }])!.text).not.toContain("\\label");
  });
});
