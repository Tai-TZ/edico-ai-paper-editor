import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  appendBibEntry,
  formatReferences,
  planBibAppend,
  lookupReference,
  referencesAsText,
  referenceStyleFromProfile,
  type FormattedReference,
} from "@/lib/api/citation-format-api";

vi.mock("@/lib/auth-store", () => ({
  getAccessToken: () => "test-token",
  logoutUser: vi.fn(),
}));

function ref(overrides: Partial<FormattedReference>): FormattedReference {
  return {
    key: "k",
    entry_type: "article",
    label: "",
    text: "T.",
    latex: "T.",
    parts: [],
    warnings: [],
    cited: true,
    ...overrides,
  };
}

describe("formatReferences", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("posts snake_case fields with the bearer token", async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ references: [], missing_keys: [] }), { status: 200 }),
    );
    await formatReferences({ style: "apa", latexContent: "\\cite{a}", bibContent: "@x{a,}" });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toMatch(/\/citations\/format$/);
    expect(JSON.parse(String(init.body))).toEqual({
      style: "apa",
      latex_content: "\\cite{a}",
      bib_content: "@x{a,}",
      include_uncited: false,
      sentence_case: false,
    });
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer test-token");
  });

  it("maps a network failure to the NETWORK_ERROR sentinel", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(
      formatReferences({ style: "ieee", latexContent: "", bibContent: "" }),
    ).rejects.toThrow("NETWORK_ERROR");
  });
});

describe("helpers", () => {
  it("falls back to IEEE for styles the formatter does not support", () => {
    expect(referenceStyleFromProfile("vancouver")).toBe("vancouver");
    expect(referenceStyleFromProfile("chicago")).toBe("ieee");
    expect(referenceStyleFromProfile(undefined)).toBe("ieee");
  });

  it("joins references with their labels", () => {
    expect(referencesAsText([ref({ label: "[1]", text: "A." }), ref({ text: "B." })])).toBe(
      "[1] A.\nB.",
    );
  });
});

describe("lookupReference", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("posts the identifier and the bibliography", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ found: false }), { status: 200 }));
    await lookupReference({ identifier: "10.1/x", bibContent: "@a{b,}" });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toMatch(/\/citations\/lookup$/);
    expect(JSON.parse(String(init.body))).toEqual({ identifier: "10.1/x", bib_content: "@a{b,}" });
  });
});

describe("appendBibEntry", () => {
  it("adds one blank line between entries and ends with a newline", () => {
    expect(appendBibEntry("@a{x,}\n\n\n", "@b{y,}")).toBe("@a{x,}\n\n@b{y,}\n");
    expect(appendBibEntry("", "  @b{y,}  ")).toBe("@b{y,}\n");
  });
});

describe("planBibAppend", () => {
  it("anchors on the shortest unique tail so only the new entry shows in the diff", () => {
    const bib = "@a{x,\n  t={1},\n}\n@b{y,\n  t={2},\n}\n";
    const plan = planBibAppend(bib, "@c{z,}");
    expect(plan.applyMode).toBe("selection");
    // "}" alone repeats; "  t={2},\n}" is the first unique tail.
    expect(plan.originalText).toBe("  t={2},\n}");
    expect(bib.replace(plan.originalText, plan.replacementText)).toBe(
      "@a{x,\n  t={1},\n}\n@b{y,\n  t={2},\n}\n\n@c{z,}\n",
    );
  });

  it("uses a document edit for an empty file", () => {
    expect(planBibAppend("  \n", "@c{z,}")).toEqual({
      applyMode: "document",
      originalText: "  \n",
      replacementText: "@c{z,}\n",
    });
  });
});
