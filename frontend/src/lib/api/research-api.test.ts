import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  checkReferenceHealth,
  exploreTopicLandscape,
  findRelatedWork,
  ResearchError,
} from "@/lib/api/research-api";
import { researchCopy } from "@/lib/research-i18n";

vi.mock("@/lib/auth-store", () => ({
  getAccessToken: () => "test-token",
  logoutUser: vi.fn(),
}));

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("research API client", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("posts snake_case bodies to the three endpoints", async () => {
    fetchMock.mockImplementation(async () => json({ ok: true }));
    await findRelatedWork({ latexContent: "\\title{T}", bibContent: "@a{b,}", fromYear: 2020 });
    await exploreTopicLandscape({ terms: ["a", "b"] });
    await checkReferenceHealth({ bibContent: "@a{b,}" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/research\/related$/);
    expect(init.headers.Authorization).toBe("Bearer test-token");
    expect(JSON.parse(init.body)).toEqual({
      latex_content: "\\title{T}",
      bib_content: "@a{b,}",
      query: "",
      from_year: 2020,
      limit: 25,
    });
    expect(String(fetchMock.mock.calls[1][0])).toMatch(/\/research\/landscape$/);
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({
      terms: ["a", "b"],
      from_year: null,
    });
    expect(String(fetchMock.mock.calls[2][0])).toMatch(/\/research\/references$/);
  });

  it("turns known error codes into ResearchError", async () => {
    fetchMock.mockResolvedValue(json({ detail: "openalex_rate_limited" }, 503));
    const error = await checkReferenceHealth({ bibContent: "x" }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ResearchError);
    expect((error as ResearchError).code).toBe("openalex_rate_limited");
  });

  it("falls back to the generic error mapping for other failures", async () => {
    fetchMock.mockResolvedValue(json({ detail: "something else" }, 500));
    const error = await exploreTopicLandscape({ terms: ["a", "b"] }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(ResearchError);
  });
});

describe("researchCopy", () => {
  it("has every error code and translated copy in both locales", () => {
    const en = researchCopy("en");
    const vi = researchCopy("vi");
    for (const copy of [en, vi]) {
      for (const code of Object.keys(en.errors) as (keyof typeof en.errors)[]) {
        expect(copy.errors[code].trim()).not.toBe("");
      }
      expect(copy.related.summary(2, 3, 1)).toContain("2");
      expect(copy.landscape.cost(10)).toContain("10");
    }
    expect(vi.related.title).not.toBe(en.related.title);
    expect(vi.references.title).not.toBe(en.references.title);
    expect(Object.keys(vi.landscape.level)).toEqual(Object.keys(en.landscape.level));
  });
});
