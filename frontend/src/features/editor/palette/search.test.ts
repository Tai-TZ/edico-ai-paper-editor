import { describe, expect, it } from "vitest";

import { buildSearchIndex, searchEntries, type SearchEntry } from "./search";

function idsFor(entries: SearchEntry[], query: string): string[] {
  return searchEntries(buildSearchIndex(entries), query).ids;
}

const named = (id: string, ...titles: string[]): SearchEntry => ({ id, titles });

describe("searchEntries", () => {
  it("finds an entry from the first letters of any word in its name", () => {
    const entries = [named("table", "Insert a table"), named("share", "Share this paper")];
    expect(idsFor(entries, "tab")).toEqual(["table"]);
    expect(idsFor(entries, "INS")).toEqual(["table"]);
  });

  it("reads Vietnamese with or without diacritics, đ included", () => {
    const entries = [named("format", "Định dạng danh sách"), named("share", "Chia sẻ bài")];
    expect(idsFor(entries, "dinh dang")).toEqual(["format"]);
    expect(idsFor(entries, "Định dạng")).toEqual(["format"]);
    // macOS hands over decomposed letters, in file names for example.
    expect(idsFor(entries, "Định dạng".normalize("NFD"))).toEqual(["format"]);
    expect(idsFor([named("file", "Dữ liệu.tex".normalize("NFD"))], "dữ")).toEqual(["file"]);
  });

  it("puts the spelling that was typed first when only the diacritics differ", () => {
    const entries = [named("document", "Tài liệu"), named("download", "Tải về")];
    expect(idsFor(entries, "tải")).toEqual(["download", "document"]);
    expect(idsFor(entries, "tài")).toEqual(["document", "download"]);
  });

  it("asks for every word when something has them all", () => {
    const entries = [
      named("import", "Import references"),
      named("format", "Format the reference list"),
      named("list", "List of figures"),
    ];
    expect(idsFor(entries, "reference list")).toEqual(["format"]);
  });

  it("offers the closest when nothing has every word, and says so", () => {
    const index = buildSearchIndex([
      named("table", "Insert a table"),
      named("image", "Insert an image"),
      named("share", "Share this paper"),
    ]);
    expect(searchEntries(index, "insert table")).toEqual({ ids: ["table"], exact: true });
    expect(searchEntries(index, "insert share table")).toEqual({
      ids: ["table", "image", "share"],
      exact: false,
    });
    // A word that is nowhere is left out, but the answer is no longer exact.
    expect(searchEntries(index, "insert video")).toEqual({ ids: ["table", "image"], exact: false });
  });

  it("listens to what a question is about, not to its small words", () => {
    const entries = [
      named("tour", "How the editor works"),
      named("table", "Insert a table", "Chèn bảng"),
      named("backup", "Sao lưu bài"),
    ];
    expect(idsFor(entries, "how do I insert a table?")).toEqual(["table"]);
    expect(idsFor(entries, "làm sao để chèn bảng")).toEqual(["table"]);
    expect(idsFor(entries, "lam sao de chen bang")).toEqual(["table"]);
    // Alone, they are all there is to go by.
    expect(idsFor(entries, "how")).toEqual(["tour"]);
    expect(idsFor(entries, "sao")).toEqual(["backup"]);
  });

  it("ranks a name above a search word, and a search word above the description", () => {
    const entries: SearchEntry[] = [
      { id: "described", titles: ["One"], details: ["Works on a table"] },
      { id: "hinted", titles: ["Two"], keywords: ["table"] },
      { id: "titled", titles: ["A table"] },
    ];
    expect(idsFor(entries, "table")).toEqual(["titled", "hinted", "described"]);
  });

  it("ranks a whole word above a beginning, and a beginning above the middle of a word", () => {
    const entries = [
      named("middle", "Subsections"),
      named("beginning", "Sectional"),
      named("whole", "A section"),
    ];
    expect(idsFor(entries, "section")).toEqual(["whole", "beginning", "middle"]);
  });

  it("ranks a short name above a long one that only happens to have the word", () => {
    const entries = [named("edit", "Sửa đoạn đang chọn bằng AI"), named("table", "Chèn bảng")];
    expect(idsFor(entries, "bang")).toEqual(["table", "edit"]);
  });

  it("keeps the given order between equals", () => {
    const entries = [named("paper", "Compile the paper"), named("chapter", "Compile a chapter")];
    expect(idsFor(entries, "compile")).toEqual(["paper", "chapter"]);
    expect(idsFor([...entries].reverse(), "compile")).toEqual(["chapter", "paper"]);
  });

  it("ranks words found side by side above the same words apart", () => {
    const entries: SearchEntry[] = [
      { id: "apart", titles: ["One"], keywords: ["related topics", "work plan"] },
      { id: "together", titles: ["Two"], keywords: ["related work"] },
    ];
    expect(idsFor(entries, "related work")).toEqual(["together", "apart"]);
  });

  it("ranks a search phrase typed in full above a name that only shares a word", () => {
    const entries: SearchEntry[] = [
      { id: "theme", titles: ["Đổi giao diện"] },
      { id: "reference", titles: ["Add a reference"], keywords: ["doi", "arxiv"] },
    ];
    expect(idsFor(entries, "doi")).toEqual(["reference", "theme"]);
    expect(idsFor(entries, "đổi")).toEqual(["theme", "reference"]);
  });

  it("reads a plural as its singular, and the other way round", () => {
    const entries = [named("read", "Read the comments"), named("add", "Add a comment")];
    expect(idsFor(entries, "comment")).toEqual(["read", "add"]);
    expect(idsFor(entries, "comments")).toEqual(["read", "add"]);
  });

  it.each(["refrence", "referrence", "refernece", "refarence", "refrenc"])(
    "forgives one slip in a longer word: %s",
    (typed) => {
      const entries = [named("reference", "Add a reference"), named("table", "Insert a table")];
      expect(idsFor(entries, typed)).toEqual(["reference"]);
    },
  );

  it("does not guess at short words", () => {
    expect(idsFor([named("table", "Insert a table")], "tbl")).toEqual([]);
  });

  it("reads past the signs around a word", () => {
    expect(idsFor([named("cite", "Cite a paper")], "\\cite{")).toEqual(["cite"]);
    expect(idsFor([named("file", "figures/fig_2-final.png")], "final")).toEqual(["file"]);
  });

  it("finds nothing for blanks and punctuation", () => {
    const entries = [named("table", "Insert a table")];
    for (const query of ["", "   ", "?!", "—"]) expect(idsFor(entries, query)).toEqual([]);
  });

  it("stays quick on hostile input", () => {
    const entries = Array.from({ length: 2000 }, (_, i) =>
      named(`s${i}`, `Section ${i} `.repeat(500)),
    );
    const index = buildSearchIndex(entries);
    const started = performance.now();
    for (const query of [
      "a".repeat(200_000),
      "a ".repeat(100_000),
      "̣".repeat(200_000),
      "x\\{".repeat(50_000),
    ]) {
      searchEntries(index, query);
    }
    expect(performance.now() - started).toBeLessThan(1000);
  });
});
