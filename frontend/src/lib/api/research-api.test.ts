import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  findJournals,
  parseTargetVenue,
  toTargetVenue,
  type VenueSuggestion,
  suggestCitations,
  checkReferenceGate,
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

  it("posts the manuscript and bibliography to the reference gate", async () => {
    fetchMock.mockImplementation(async () => json({ cited: 0, items: [] }));
    await checkReferenceGate({ latexContent: "\\cite{a}", bibContent: "@a{a,}" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/research\/reference-gate$/);
    expect(JSON.parse(init.body)).toEqual({ latex_content: "\\cite{a}", bib_content: "@a{a,}" });
  });

  it("posts the selected sentence for citation suggestions", async () => {
    fetchMock.mockImplementation(async () => json({ works: [] }));
    await suggestCitations({ sentence: "Claim.", context: "Para.", bibContent: "", limit: 5 });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/research\/cite-suggestions$/);
    expect(JSON.parse(init.body)).toEqual({
      sentence: "Claim.",
      context: "Para.",
      bib_content: "",
      from_year: null,
      limit: 5,
    });
  });

  it("posts the manuscript to the journal finder", async () => {
    fetchMock.mockImplementation(async () => json({ venues: [] }));
    await findJournals({ latexContent: "\\title{T}", bibContent: "", fromYear: 2022 });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/research\/journals$/);
    expect(JSON.parse(init.body)).toEqual({
      latex_content: "\\title{T}",
      bib_content: "",
      query: "",
      from_year: 2022,
    });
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
    for (const copy of [en, vi]) {
      for (const status of Object.keys(en.gate.status) as (keyof typeof en.gate.status)[]) {
        expect(copy.gate.status[status].trim()).not.toBe("");
        expect(copy.gate.explain[status].trim()).not.toBe("");
      }
      expect(copy.gate.acknowledge(2)).toContain("2");
      expect(copy.gate.noCitations).toContain("\\cite");
    }
    expect(vi.gate.title).not.toBe(en.gate.title);
    for (const copy of [en, vi]) {
      expect(copy.cite.match(42)).toContain("42");
      expect(copy.cite.citeDescription("k")).toContain("k");
      expect(copy.errors.sentence_too_short.trim()).not.toBe("");
    }
    expect(vi.cite.title).not.toBe(en.cite.title);
  });
});

describe("target venue", () => {
  it("keeps only the stable venue facts and reads them back defensively", () => {
    const venue = {
      id: "S1",
      name: "J. Chem",
      type: "journal",
      publisher: "Pub",
      issn: "1234-5678",
      homepage: "https://example.org/j",
      apc_usd: 2000,
      fit: 1,
    } as unknown as VenueSuggestion;
    const target = toTargetVenue(venue);
    expect(target).toEqual({
      id: "S1",
      name: "J. Chem",
      publisher: "Pub",
      issn: "1234-5678",
      homepage: "https://example.org/j",
      type: "journal",
    });
    expect(parseTargetVenue(target)).toEqual(target);
    expect(parseTargetVenue({ ...target, homepage: "javascript:alert(1)" })?.homepage).toBe("");
    expect(parseTargetVenue({ id: "W1", name: "x" })).toBeNull();
    expect(parseTargetVenue(null)).toBeNull();
    expect(parseTargetVenue("S1")).toBeNull();
  });

  it("has journal copy in both locales", () => {
    for (const locale of ["en", "vi"] as const) {
      const t = researchCopy(locale).journals;
      expect(t.similar(3)).toContain("3");
      expect(t.types.journal.trim()).not.toBe("");
      expect(t.bannerHint.trim()).not.toBe("");
    }
  });
});
