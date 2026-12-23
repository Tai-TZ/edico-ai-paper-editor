import { describe, expect, it } from "vitest";

import { isAskInput, linkSourceNumbers, sourceOfHref, type AskSource } from "@/lib/ask";

const source = (n: number): AskSource => ({
  n,
  cited: true,
  in_bib_key: "",
  id: `W${n}`,
  title: `Paper ${n}`,
  year: 2024,
  authors: [],
  author_count: 0,
  venue: "",
  doi: "",
  arxiv_id: "",
  cited_by_count: 0,
  is_retracted: false,
  oa_url: "",
  url: `https://openalex.org/W${n}`,
  abstract_snippet: "",
});

describe("isAskInput", () => {
  it("matches the /ask command only", () => {
    expect(isAskInput("/ask")).toBe(true);
    expect(isAskInput(" /ASK what is RAG?")).toBe(true);
    expect(isAskInput("/research RAG")).toBe(true);
    expect(isAskInput("/asking")).toBe(false);
    expect(isAskInput("please /ask")).toBe(false);
  });
});

describe("linkSourceNumbers", () => {
  const sources = [source(1), source(2)];

  it("links only numbers that name a source", () => {
    expect(linkSourceNumbers("A [1][2], not [3] or [2020].", sources)).toBe(
      "A [\\[1\\]](#source-1)[\\[2\\]](#source-2), not [3] or [2020].",
    );
  });

  it("leaves text that is already a link alone", () => {
    expect(linkSourceNumbers("[1](https://evil.example)", sources)).toBe(
      "[1](https://evil.example)",
    );
  });

  it("finds the source of its own links and of nothing else", () => {
    expect(sourceOfHref("#source-2", sources)?.id).toBe("W2");
    expect(sourceOfHref("#source-9", sources)).toBeNull();
    expect(sourceOfHref("https://evil.example/#source-2", sources)).toBeNull();
    expect(sourceOfHref(undefined, sources)).toBeNull();
  });
});
