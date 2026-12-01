import { describe, expect, it } from "vitest";

import {
  buildLatexTable,
  detectDelimiter,
  escapeLatexCell,
  guessAlignment,
  hasBooktabs,
  MAX_TABLE_COLS,
  parseDelimited,
  planBooktabsImport,
  suggestTableLabel,
} from "./latex-table";

const options = { header: true, booktabs: true, escape: true, caption: "", label: "" };

describe("parseDelimited", () => {
  it("reads tab-separated cells copied from a spreadsheet", () => {
    const { rows, truncated } = parseDelimited("Model\tAcc\tF1\r\nBERT\t91.2\t88.0\r\n\r\n");
    expect(rows).toEqual([
      ["Model", "Acc", "F1"],
      ["BERT", "91.2", "88.0"],
    ]);
    expect(truncated).toBe(false);
  });

  it("honours quoted CSV fields and pads short rows", () => {
    const { rows } = parseDelimited('name,note\n"Smith, J.","said ""hi""\nthen left"\nLee');
    expect(rows).toEqual([
      ["name", "note"],
      ["Smith, J.", 'said "hi"\nthen left'],
      ["Lee", ""],
    ]);
  });

  it("prefers the separator that splits every line the same way", () => {
    expect(detectDelimiter("a;b;c\n1,5;2,5;3\n")).toBe(";");
    expect(detectDelimiter("a,b\n1,2\n")).toBe(",");
  });

  it("caps very wide pastes", () => {
    const wide = Array.from({ length: MAX_TABLE_COLS + 5 }, (_, i) => `c${i}`).join("\t");
    const { rows, truncated } = parseDelimited(wide);
    expect(rows[0]).toHaveLength(MAX_TABLE_COLS);
    expect(truncated).toBe(true);
  });
});

describe("buildLatexTable", () => {
  const rows = [
    ["Method", "Accuracy (%)", "n"],
    ["Ours_v2 & co", "91.2", "1,024"],
    ["Baseline", "87.5", "980"],
  ];

  it("writes a booktabs table, escaping specials and right-aligning numbers", () => {
    const tex = buildLatexTable(rows, { ...options, caption: "Main results", label: "tab:main" });
    expect(tex).toBe(
      [
        "\\begin{table}[htbp]",
        "  \\centering",
        "  \\caption{Main results}",
        "  \\label{tab:main}",
        "  \\begin{tabular}{lrr}",
        "    \\toprule",
        "    Method & Accuracy (\\%) & n \\\\",
        "    \\midrule",
        "    Ours\\_v2 \\& co & 91.2 & 1,024 \\\\",
        "    Baseline & 87.5 & 980 \\\\",
        "    \\bottomrule",
        "  \\end{tabular}",
        "\\end{table}",
      ].join("\n"),
    );
  });

  it("uses \\hline without booktabs and keeps LaTeX cells when escaping is off", () => {
    const tex = buildLatexTable([["$\\alpha$", "0.5"]], {
      ...options,
      header: false,
      booktabs: false,
      escape: false,
    });
    expect(tex).toContain("    \\hline\n    $\\alpha$ & 0.5 \\\\\n    \\hline");
    expect(tex).not.toContain("\\caption");
  });
});

describe("helpers", () => {
  it("escapes every LaTeX special character", () => {
    expect(escapeLatexCell("a\\b&c%d$e#f_g{h}i~j^k")).toBe(
      "a\\textbackslash{}b\\&c\\%d\\$e\\#f\\_g\\{h\\}i\\textasciitilde{}j\\textasciicircum{}k",
    );
  });

  it("treats percentages, signs, exponents and decimal commas as numbers", () => {
    const rows = [
      ["h1", "h2"],
      ["12.5%", "x"],
      ["±0.02", "y"],
      ["3e-4", "3,5"],
    ];
    expect(guessAlignment(rows, true)).toEqual(["r", "l"]);
  });

  it("makes a label from a Vietnamese caption", () => {
    expect(suggestTableLabel("Kết quả chính (n=40)")).toBe("tab:ket-qua-chinh-n-40");
    expect(suggestTableLabel("  ")).toBe("tab:table");
  });

  it("finds booktabs in the preamble, ignoring comments and the body", () => {
    expect(hasBooktabs("\\usepackage[x]{array, booktabs}\n\\begin{document}")).toBe(true);
    expect(hasBooktabs("% \\usepackage{booktabs}\n\\begin{document}")).toBe(false);
    expect(hasBooktabs("\\begin{document}\n\\usepackage{booktabs}")).toBe(false);
    expect(planBooktabsImport("x\n\\begin{document}")?.replacementText).toBe(
      "\\usepackage{booktabs}\n\\begin{document}",
    );
    expect(planBooktabsImport("no document")).toBeNull();
  });
});
