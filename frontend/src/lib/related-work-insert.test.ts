import { describe, expect, it } from "vitest";

import type { TexFile } from "@/lib/project-includes";
import { planRelatedWork } from "@/lib/related-work-insert";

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

  it("does not take an overview of the method or a comparison for the section", () => {
    const vietnamese = paper(
      "\\section{Giới thiệu}\nMở.\n\\section{Phương pháp}\n\\subsection{Tổng quan mô hình}\nHai khối.",
    );
    expect(applied([{ path: "main.tex", content: vietnamese }])!.result).toContain(
      "Mở.\n\n\\section{Nghiên cứu liên quan}",
    );
    const english = paper(
      "\\section{Introduction}\nHi.\n\\section{Results}\n\\subsection{Comparison with previous work}\nT.\n\\subsection{Comparison with Related Work}\nU.",
    );
    expect(applied([{ path: "main.tex", content: english }])!.result).toContain(
      "Hi.\n\n\\section{Related Work}",
    );
  });

  it.each(["Tổng quan", "Tổng quan tình hình nghiên cứu", "Tổng quan về tài liệu", "Prior Work"])(
    "knows the section called %s",
    (title) => {
      const content = paper(`\\section{Introduction}\nHi.\n\\section{${title}}\nOld.`);
      expect(applied([{ path: "main.tex", content }])!.newSection).toBe(false);
    },
  );

  it("stops before the next section when that one is in another file", () => {
    const files = [
      {
        path: "main.tex",
        content: paper(
          "\\section{Introduction}\n\\input{intro}\n\\input{body}\n\\bibliography{refs}",
        ),
      },
      { path: "intro.tex", content: "Hello, without a heading." },
      { path: "body.tex", content: "\\input{method}" },
      { path: "method.tex", content: "\\section{Method}\nM." },
    ];
    expect(applied(files)!.result).toContain(
      `\\input{intro}\n\n\\section{Related Work}\n\\label{sec:related-work}\n\n${BODY}\n\n\\input{body}`,
    );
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
