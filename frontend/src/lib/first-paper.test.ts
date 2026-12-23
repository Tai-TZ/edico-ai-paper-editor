import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { JourneySheet } from "@/components/first-paper/journey-sheet";
import { VenuePath } from "@/components/first-paper/venue-path";
import {
  CLOCKS,
  EMPTY_PROGRESS,
  GOALS,
  ICORE_SHARES,
  MATERIALS,
  nextStep,
  PAPER_PARTS,
  parseProgress,
  ROLES,
  SOURCES,
  STEP_IDS,
  suggestVenue,
  trustVerdict,
  VENUE_KINDS,
} from "@/lib/first-paper";
import { firstPaperCopy } from "@/lib/first-paper-i18n";

/** Every string of the copy with its path; functions are called with sample arguments. */
function strings(value: unknown, path = ""): [string, string][] {
  if (typeof value === "string") return [[path, value]];
  if (typeof value === "function") return [[path, String(value(3, 8))]];
  if (value && typeof value === "object") {
    return Object.entries(value).flatMap(([key, child]) => strings(child, `${path}.${key}`));
  }
  return [];
}

// `forYouLabel` takes text and `share` a formatted number, so they get a string here.
const withText = (locale: "en" | "vi") => {
  const copy = firstPaperCopy(locale);
  return strings({
    ...copy,
    forYouLabel: copy.forYouLabel("Student"),
    ranks: { ...copy.ranks, share: copy.ranks.share("7.5") },
  });
};

describe("first paper copy", () => {
  it("has the same entries in both languages, none empty", () => {
    const en = withText("en");
    const vi = withText("vi");
    expect(vi.map(([path]) => path)).toEqual(en.map(([path]) => path));
    expect([...en, ...vi].filter(([, text]) => !text.trim())).toEqual([]);
  });

  it("uses no em dash", () => {
    expect([...withText("en"), ...withText("vi")].filter(([, text]) => text.includes("—"))).toEqual(
      [],
    );
  });

  it("describes every step for every reader", () => {
    for (const locale of ["en", "vi"] as const) {
      const copy = firstPaperCopy(locale);
      expect(Object.keys(copy.steps)).toEqual([...STEP_IDS]);
      expect(Object.keys(copy.parts)).toEqual([...PAPER_PARTS]);
      expect(Object.keys(copy.venues)).toEqual([...VENUE_KINDS]);
      expect(Object.keys(copy.sources).sort()).toEqual(SOURCES.map((s) => s.id).sort());
      for (const id of STEP_IDS) expect(Object.keys(copy.steps[id].forRole)).toEqual([...ROLES]);
    }
  });
});

describe("suggestVenue", () => {
  it("always offers a second, different place", () => {
    for (const material of MATERIALS) {
      for (const goal of GOALS) {
        const { first, then } = suggestVenue(material, goal);
        expect(then).not.toBe(first);
      }
    }
  });

  it("never leaves the work without peer review", () => {
    for (const material of MATERIALS) {
      for (const goal of GOALS) {
        const { first, then } = suggestVenue(material, goal);
        expect([first, then].some((kind) => kind !== "preprint")).toBe(true);
      }
    }
  });

  it("sends an idea without results to a workshop, whatever the goal", () => {
    for (const goal of GOALS) expect(suggestVenue("idea", goal).first).toBe("workshop");
  });

  it("matches tools with a software journal and full stories with a journal", () => {
    expect(suggestVenue("software", "depth").first).toBe("software");
    expect(suggestVenue("software", "meet").first).toBe("conference");
    expect(suggestVenue("thesis", "depth").first).toBe("journal");
    expect(suggestVenue("results", "fast")).toEqual({ first: "preprint", then: "conference" });
  });
});

describe("progress", () => {
  it("starts empty when nothing is saved or the value is broken", () => {
    for (const raw of [null, "", "{", "null", "3", '"x"', "[]"]) {
      expect(parseProgress(raw)).toEqual(EMPTY_PROGRESS);
    }
  });

  it("keeps known steps in order and drops the rest", () => {
    const raw = JSON.stringify({ role: "developer", done: ["write", "question", "nope", 4] });
    expect(parseProgress(raw)).toEqual({ role: "developer", done: ["question", "write"] });
    expect(parseProgress(JSON.stringify({ role: "king", done: "all" }))).toEqual(EMPTY_PROGRESS);
  });

  it("resumes at the first step that is not done", () => {
    expect(nextStep([])).toBe("question");
    expect(nextStep(["question", "work"])).toBe("read");
    expect(nextStep(STEP_IDS)).toBe("publish");
  });
});

describe("trustVerdict", () => {
  it("warns on any no, and approves only when all are yes", () => {
    expect(trustVerdict([null, null])).toEqual({ kind: "start", count: 2 });
    expect(trustVerdict(["yes", null])).toEqual({ kind: "more", count: 1 });
    expect(trustVerdict(["no", null])).toEqual({ kind: "warn", count: 1 });
    expect(trustVerdict(["yes", "yes"])).toEqual({ kind: "good", count: 0 });
  });
});

describe("figures", () => {
  it("uses numbers that agree with their sources", () => {
    const days = (Date.UTC(2026, 8, 24) - Date.UTC(2026, 4, 6)) / 86_400_000;
    expect(CLOCKS.neurips.decision).toBe(days);
    expect(ICORE_SHARES.reduce((sum, r) => sum + r.share, 0)).toBeCloseTo(100, 0);
  });

  it("draws every step and every venue, hidden from screen readers", () => {
    for (const step of STEP_IDS) {
      expect(renderToStaticMarkup(createElement(JourneySheet, { step }))).toContain("aria-hidden");
    }
    const rings = VENUE_KINDS.map(
      (kind) =>
        renderToStaticMarkup(createElement(VenuePath, { kind })).match(/r="10"/g)?.length ?? 0,
    );
    expect(rings).toEqual([1, 1, 3, 1, 0]);
  });
});
