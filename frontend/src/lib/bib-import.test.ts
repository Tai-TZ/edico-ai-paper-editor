import { describe, expect, it } from "vitest";

import {
  detectFormat,
  makeKey,
  normalizeDoi,
  parseBibtex,
  parseIdentifiers,
  parseRis,
  planImport,
} from "./bib-import";

const ZOTERO = `
% exported from Zotero
@comment{jabref-meta: x}
@article{vaswani2017attention,
  title = {Attention Is All You {Need}},
  author = {Vaswani, Ashish and Shazeer, Noam},
  year = {2017},
  doi = {10.48550/arXiv.1706.03762}
}

@inproceedings(he2016deep,
  title = "Deep Residual Learning",
  booktitle = {CVPR},
  doi = {https://doi.org/10.1109/CVPR.2016.90}
)
@misc{broken,
  title = {never closed
`;

const RIS = `TY  - JOUR
AU  - Nguyễn, Văn An
AU  - Tran, Binh
TI  - Deep learning for crop yield & rainfall_prediction
T2  - Journal of AI Research
PY  - 2023
VL  - 12
IS  - 3
SP  - 101
EP  - 118
DO  - 10.1000/JAIR.2023.55
ER  -
TY  - CONF
AU  - Lee, Kim
TI  - A survey of transformers
T2  - Proceedings of ACL
PY  - 2021///
ER  - `;

describe("parsing", () => {
  it("detects the format of a paste", () => {
    expect(detectFormat(ZOTERO)).toBe("bibtex");
    expect(detectFormat(RIS)).toBe("ris");
    expect(detectFormat("10.1109/CVPR.2016.90\n1706.03762")).toBe("identifiers");
  });

  it("reads BibTeX entries, skipping @comment and an unclosed last entry", () => {
    const entries = parseBibtex(ZOTERO);
    expect(entries.map((e) => e.key)).toEqual(["vaswani2017attention", "he2016deep"]);
    expect(entries[0]!.title).toBe("Attention Is All You {Need}");
    expect(entries[0]!.doi).toBe("10.48550/arxiv.1706.03762");
    expect(entries[1]!.doi).toBe("10.1109/cvpr.2016.90");
    expect(entries[1]!.bibtex.startsWith("@inproceedings(he2016deep")).toBe(true);
  });

  it("converts RIS records field by field, escaping LaTeX specials", () => {
    const [journal, conf] = parseRis(RIS);
    expect(journal!.key).toBe("nguyen2023deep");
    expect(journal!.bibtex).toContain("author = {Nguyễn, Văn An and Tran, Binh}");
    expect(journal!.bibtex).toContain(
      "title = {Deep learning for crop yield \\& rainfall\\_prediction}",
    );
    expect(journal!.bibtex).toContain("journal = {Journal of AI Research}");
    expect(journal!.bibtex).toContain("pages = {101--118}");
    expect(journal!.bibtex).toContain("doi = {10.1000/jair.2023.55}");
    expect(conf!.bibtex.startsWith("@inproceedings{lee2021survey,")).toBe(true);
    expect(conf!.bibtex).toContain("booktitle = {Proceedings of ACL}");
  });

  it("escapes backslashes so an RIS record cannot carry a LaTeX command", () => {
    const [entry] = parseRis(
      "TY  - JOUR\nTI  - Evil \\input{/etc/passwd} ~ 50% {x}\nPY  - 2020\nER  - ",
    );
    expect(entry!.bibtex).toContain(
      "title = {Evil \\textbackslash{}input/etc/passwd \\textasciitilde{} 50\\% x}",
    );
  });

  it("keeps a crafted URL or page range from closing the field", () => {
    const [entry] = parseRis(
      "TY  - JOUR\nTI  - T\nSP  - 1}\nEP  - 2\nUR  - http://x.org/a}, note = {\\input{y}\nER  - ",
    );
    expect(entry!.bibtex).toContain("pages = {1--2}");
    expect(entry!.bibtex).toContain("url = {http://x.org/a, note = inputy}");
    expect(entry!.bibtex).not.toContain("\\input");
  });

  it("collects DOIs and arXiv IDs from lines and links, once each", () => {
    expect(
      parseIdentifiers(
        "https://doi.org/10.1109/CVPR.2016.90.\narXiv:1706.03762v5\nhttps://arxiv.org/abs/2005.14165\n10.1109/cvpr.2016.90\nnot an id",
      ),
    ).toEqual(["10.1109/cvpr.2016.90", "1706.03762v5", "2005.14165"]);
  });

  it("normalises DOIs and makes ASCII keys", () => {
    expect(normalizeDoi("doi: 10.1000/ABC-1),")).toBe("10.1000/abc-1");
    expect(normalizeDoi("no doi here")).toBe("");
    expect(makeKey("Đặng, Thu", "2020", "The impact of rain")).toBe("dang2020impact");
    expect(makeKey("", "", "")).toBe("ref");
  });
});

describe("planImport", () => {
  const existing = `@article{he2016deep, title={x}, doi={10.1109/CVPR.2016.90}}
@article{smith2020, title={y}}`;

  it("skips works already cited by DOI and renames taken keys", () => {
    const plan = planImport(
      [
        ...parseBibtex(ZOTERO),
        {
          key: "smith2020",
          bibtex: "@article{smith2020,\n  title = {Other}\n}",
          title: "Other",
          doi: "",
        },
        {
          key: "smith2020",
          bibtex: "@article{smith2020,\n  title = {Third}\n}",
          title: "Third",
          doi: "",
        },
      ],
      existing,
    );
    expect(plan.map((p) => p.status)).toEqual(["new", "duplicate", "new", "new"]);
    expect(plan[1]).toMatchObject({ existingKey: "he2016deep" });
    expect(plan[2]).toMatchObject({ renamedFrom: "smith2020", entry: { key: "smith2020b" } });
    expect(plan[3]!.entry.key).toBe("smith2020c");
    expect(plan[3]!.entry.bibtex.startsWith("@article{smith2020c,")).toBe(true);
  });

  it("treats a DOI repeated within the paste as a duplicate", () => {
    const twice = [...parseBibtex(ZOTERO), ...parseBibtex(ZOTERO)];
    const plan = planImport(twice, "");
    expect(plan.filter((p) => p.status === "new")).toHaveLength(2);
  });
});
