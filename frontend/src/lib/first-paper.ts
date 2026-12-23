/** Data and pure logic of the "first paper" guide (no React, no copy). */

export const STEP_IDS = [
  "question",
  "read",
  "work",
  "venue",
  "write",
  "check",
  "review",
  "publish",
] as const;
export type StepId = (typeof STEP_IDS)[number];

export const ROLES = ["student", "researcher", "developer"] as const;
export type Role = (typeof ROLES)[number];

export const PAPER_PARTS = [
  "title",
  "abstract",
  "introduction",
  "related",
  "method",
  "results",
  "discussion",
  "conclusion",
  "references",
] as const;
export type PaperPart = (typeof PAPER_PARTS)[number];

export const VENUE_KINDS = ["workshop", "conference", "journal", "software", "preprint"] as const;
export type VenueKind = (typeof VENUE_KINDS)[number];

export const MATERIALS = ["idea", "results", "thesis", "software"] as const;
export type Material = (typeof MATERIALS)[number];

export const GOALS = ["feedback", "meet", "depth", "fast"] as const;
export type Goal = (typeof GOALS)[number];

const BY_GOAL: Record<Goal, VenueKind> = {
  feedback: "workshop",
  meet: "conference",
  depth: "journal",
  fast: "preprint",
};

/** Where to send the work first, and the usual second choice. */
export function suggestVenue(
  material: Material,
  goal: Goal,
): { first: VenueKind; then: VenueKind } {
  // An idea without results has nothing to review yet, whatever its author hopes for.
  if (material === "idea") return { first: "workshop", then: "conference" };
  if (material === "software") {
    return goal === "meet"
      ? { first: "conference", then: "software" }
      : { first: "software", then: goal === "fast" ? "preprint" : "conference" };
  }
  const first = BY_GOAL[goal];
  // A preprint is not peer reviewed, so it always goes with a place that is.
  if (first === "preprint")
    return { first, then: material === "thesis" ? "journal" : "conference" };
  if (first === "workshop") return { first, then: "conference" };
  return { first, then: first === "journal" ? "conference" : "journal" };
}

/** Days between submission and each decision, from the venues' own pages (see `SOURCES`). */
export const CLOCKS = {
  /** NeurIPS 2026: full papers due 6 May, authors notified 24 September. */
  neurips: { decision: 141 },
  /** PLOS ONE medians, January to June 2023. */
  plos: { firstDecision: 45, accepted: 188, published: 204 },
} as const;

/** Papers accepted out of every 100 submitted. */
export const ACCEPTED_OF_100 = { nature: 8, plos: 31 } as const;

/** Share of the 825 conferences in each ICORE rank, in percent (regional B and C included). */
export const ICORE_SHARES = [
  { rank: "A*", share: 7.5 },
  { rank: "A", share: 13.1 },
  { rank: "B", share: 30.9 },
  { rank: "C", share: 48.5 },
] as const;

/** Minutes a beginner spends on each pass over a paper (Keshav 2007; upper ends). */
export const READING_PASSES = [10, 60, 300] as const;

export const SOURCES = [
  { id: "keshav", url: "http://ccr.sigcomm.org/online/files/p83-keshavA.pdf" },
  { id: "neurips", url: "https://neurips.cc/Conferences/2026/CallForPapers" },
  { id: "plos", url: "https://journals.plos.org/plosone/s/journal-information" },
  {
    id: "nature",
    url: "https://www.nature.com/nature/for-authors/editorial-criteria-and-processes",
  },
  { id: "icore", url: "https://portal.core.edu.au/conf-ranks/" },
  { id: "tcs", url: "https://thinkchecksubmit.org/journals/" },
  { id: "tca", url: "https://thinkcheckattend.org/" },
  { id: "doaj", url: "https://doaj.org/" },
  {
    id: "icmje",
    url: "https://www.icmje.org/recommendations/browse/roles-and-responsibilities/defining-the-role-of-authors-and-contributors.html",
  },
  {
    id: "overlap",
    url: "https://www.icmje.org/recommendations/browse/publishing-and-editorial-issues/overlapping-publications.html",
  },
  { id: "arr", url: "https://aclrollingreview.org/authors" },
  { id: "arxiv", url: "https://info.arxiv.org/help/endorsement.html" },
  { id: "joss", url: "https://joss.readthedocs.io/en/latest/submitting.html" },
] as const;
export type SourceId = (typeof SOURCES)[number]["id"];

export type GuideProgress = { role: Role; done: StepId[] };

export const EMPTY_PROGRESS: GuideProgress = { role: "student", done: [] };
export const PROGRESS_KEY = "edico-first-paper";

/** Saved progress, read defensively: unknown roles and steps are dropped. */
export function parseProgress(raw: string | null): GuideProgress {
  if (!raw) return EMPTY_PROGRESS;
  try {
    const value = JSON.parse(raw) as { role?: unknown; done?: unknown } | null;
    const done = Array.isArray(value?.done) ? value.done : [];
    return {
      role: ROLES.find((r) => r === value?.role) ?? EMPTY_PROGRESS.role,
      done: STEP_IDS.filter((id) => done.includes(id)),
    };
  } catch {
    return EMPTY_PROGRESS;
  }
}

/** The first step not marked done; the last one when all are. */
export function nextStep(done: readonly StepId[]): StepId {
  return STEP_IDS.find((id) => !done.includes(id)) ?? "publish";
}

export type TrustAnswer = "yes" | "no" | null;

/** What the answers to the venue checklist add up to: any "no" is a warning sign. */
export function trustVerdict(answers: readonly TrustAnswer[]) {
  const warnings = answers.filter((a) => a === "no").length;
  const open = answers.filter((a) => a === null).length;
  if (warnings > 0) return { kind: "warn", count: warnings } as const;
  if (open === answers.length) return { kind: "start", count: open } as const;
  return open > 0
    ? ({ kind: "more", count: open } as const)
    : ({ kind: "good", count: 0 } as const);
}
