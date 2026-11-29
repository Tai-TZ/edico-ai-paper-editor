import { describe, expect, it } from "vitest";

import {
  isCheckDue,
  mergeWatch,
  parseResearchSnapshot,
  snapshotFromRelated,
  authorsLine,
  bibFileWithKey,
  findBibEntry,
  formatShare,
  formatTrend,
  manuscriptSource,
  planBibReplace,
  rekeyBibEntry,
  workIdentifier,
} from "./research";
import type { ProjectFile } from "./project-store";
import type { RelatedWork, ResearchRelatedResponse } from "./api/research-api";

const file = (path: string, content: string) => ({ path, content }) as ProjectFile;

describe("manuscriptSource", () => {
  it("puts the main file first and skips non-tex files", () => {
    const files = [file("intro.tex", "B"), file("refs.bib", "X"), file("main.tex", "A")];
    expect(manuscriptSource(files, "main.tex")).toBe("A\nB");
  });
});

describe("formatting", () => {
  it("formats trends and shares", () => {
    expect(formatTrend(2.509)).toBe("+251%");
    expect(formatTrend(-0.12)).toBe("−12%");
    expect(formatTrend(null)).toBe("");
    expect(formatShare(0.0061)).toBe("0.6%");
    expect(formatShare(0.0004)).toBe("<0.1%");
    expect(formatShare(0.3053)).toBe("31%");
  });

  it("shortens author lists and picks an identifier", () => {
    expect(authorsLine({ authors: ["A", "B", "C", "D"], author_count: 9 })).toBe("A, B, C et al.");
    expect(authorsLine({ authors: ["A"], author_count: 1 })).toBe("A");
    expect(workIdentifier({ doi: "", arxiv_id: "2101.00001" })).toBe("2101.00001");
  });
});

const BIB = `@article{keep,
  title = {Keep {Me}},
}

@misc{old, title={Old {B}race version}, eprint = {2012.07397}}
@book(paren, title = {P})
`;

describe("bib entry edits", () => {
  it("finds an entry by key with nested braces", () => {
    const span = findBibEntry(BIB, "old");
    expect(span && BIB.slice(span.start, span.end)).toBe(
      "@misc{old, title={Old {B}race version}, eprint = {2012.07397}}",
    );
    const paren = findBibEntry(BIB, "paren");
    expect(paren && BIB.slice(paren.start, paren.end)).toBe("@book(paren, title = {P})");
    expect(findBibEntry(BIB, "missing")).toBeNull();
    expect(findBibEntry(BIB, "kee")).toBeNull();
  });

  it("re-keys a looked-up entry and plans a targeted replacement", () => {
    expect(rekeyBibEntry("@article{bongini2021molecular,\n  title={T}\n}", "old")).toBe(
      "@article{old,\n  title={T}\n}",
    );
    const plan = planBibReplace(BIB, "old", "@article{new2021,\n  journal={Neurocomputing}\n}");
    expect(plan).toEqual({
      applyMode: "selection",
      originalText: "@misc{old, title={Old {B}race version}, eprint = {2012.07397}}",
      replacementText: "@article{old,\n  journal={Neurocomputing}\n}",
    });
    expect(planBibReplace(BIB, "missing", "@a{b,}")).toBeNull();
  });

  it("falls back to a document edit when the old entry text repeats", () => {
    const twice = "@misc{x, a={1}}\n@misc{x, a={1}}\n";
    const plan = planBibReplace(twice, "x", "@misc{y, a={2}}");
    expect(plan?.applyMode).toBe("document");
    expect(plan?.replacementText).toBe("@misc{x, a={2}}\n@misc{x, a={1}}\n");
  });

  it("finds the .bib that defines a key", () => {
    const files = [file("main.tex", "@misc{old,}"), file("a.bib", "@misc{z,}"), file("b.bib", BIB)];
    expect(bibFileWithKey(files, "old")?.path).toBe("b.bib");
    expect(bibFileWithKey(files, "nope")).toBeNull();
  });
});

const work = (id: string) => ({ id, title: `Paper ${id}` }) as RelatedWork;
const related = (ids: string[]): ResearchRelatedResponse => ({
  manuscript: { title: "T", has_abstract: true, keywords: [] },
  query: "q",
  total: ids.length,
  works: ids.map(work),
  venues: [],
  years: [],
  key_terms: ["k"],
});

describe("research snapshot", () => {
  const now = new Date("2026-11-29T10:00:00Z");

  it("saves a search and merges a later check", () => {
    const snap = snapshotFromRelated(related(["W1", "W2"]), "", now);
    expect(snap.lastChecked).toBe("2026-11-29");
    expect(snap.seenIds).toEqual(["W1", "W2"]);
    const later = new Date("2026-12-10T08:00:00Z");
    const merged = mergeWatch(
      snap,
      { query: "q", since: "2026-11-29", total: 2, works: [work("W3"), work("W1")] },
      later,
    );
    expect(merged.newIds).toEqual(["W3"]); // W1 was already seen
    expect(merged.related.works.map((w) => w.id)).toEqual(["W3", "W1", "W2"]);
    expect(merged.seenIds).toEqual(["W3", "W1", "W2"]);
    expect(merged.lastChecked).toBe("2026-12-10");
  });

  it("knows when a check is due", () => {
    const snap = snapshotFromRelated(related([]), "", now);
    expect(isCheckDue(snap, new Date("2026-12-05T00:00:00Z"))).toBe(false);
    expect(isCheckDue(snap, new Date("2026-12-06T00:00:00Z"))).toBe(true);
    expect(isCheckDue({ ...snap, lastChecked: "bad" }, now)).toBe(true);
  });

  it("reads a saved snapshot defensively", () => {
    const snap = snapshotFromRelated(related(["W1"]), "my query", now);
    expect(parseResearchSnapshot(JSON.parse(JSON.stringify(snap)))).toEqual(snap);
    expect(parseResearchSnapshot({ ...snap, seenIds: ["W1", "x|y", 3] })?.seenIds).toEqual(["W1"]);
    expect(parseResearchSnapshot({ ...snap, lastChecked: "29/11/2026" })).toBeNull();
    expect(parseResearchSnapshot({ savedAt: "x" })).toBeNull();
    expect(parseResearchSnapshot(null)).toBeNull();
  });
});
