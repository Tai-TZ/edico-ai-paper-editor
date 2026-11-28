import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  formatReferences,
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
