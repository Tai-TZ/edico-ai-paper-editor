import { describe, expect, it } from "vitest";

import { pdfInfoToMetadata } from "./pdf-info";

describe("pdfInfoToMetadata", () => {
  it("keeps the string fields Preflight inspects", () => {
    expect(
      pdfInfoToMetadata({
        Author: " Jane Doe ",
        Title: "Paper",
        Subject: "",
        Keywords: "a, b",
        Creator: "LaTeX with hyperref",
        Producer: "pdfTeX",
      }),
    ).toEqual({
      author: "Jane Doe",
      title: "Paper",
      subject: "",
      keywords: "a, b",
      creator: "LaTeX with hyperref",
    });
  });

  it("tolerates a missing or odd info dictionary", () => {
    const empty = { author: "", title: "", subject: "", keywords: "", creator: "" };
    expect(pdfInfoToMetadata(undefined)).toEqual(empty);
    expect(pdfInfoToMetadata({ Author: 42, Title: null })).toEqual(empty);
  });

  it("caps very long values at the backend's field limit", () => {
    expect(pdfInfoToMetadata({ Author: "x".repeat(5000) }).author).toHaveLength(2000);
  });
});
