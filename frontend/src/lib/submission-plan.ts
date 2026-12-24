/** Plans a submission back from its deadline (no React, no copy, no clock of its own). */
import { CLOCKS, type StepId } from "@/lib/first-paper";

const DAY_MS = 86_400_000;

/** The steps a writer controls; the last two belong to the venue. */
export const STEPS_BEFORE = ["question", "read", "work", "venue", "write", "check"] as const;
export type StepBefore = (typeof STEPS_BEFORE)[number];
export const STEPS_AFTER = ["review", "publish"] as const;

export const PLAN_VENUES = ["conference", "journal"] as const;
export type PlanVenue = (typeof PLAN_VENUES)[number];

/** Edico's own starting split, not a rule from a source: fewest days first, then shares of the rest. */
const FEWEST_DAYS: Record<StepBefore, number> = {
  question: 2,
  read: 5,
  work: 14,
  venue: 1,
  write: 10,
  check: 3,
};
const SHARES: Record<StepBefore, number> = {
  question: 5,
  read: 15,
  work: 40,
  venue: 3,
  write: 27,
  check: 10,
};

/** Whole days since 1970 of a calendar date such as "2027-05-06"; null when it is not a date. */
export function toDay(iso: string | null | undefined): number | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const ms = Date.parse(`${iso}T00:00:00Z`);
  // Some engines roll "2027-02-30" over to March instead of refusing it.
  return Number.isNaN(ms) || fromDay(ms / DAY_MS) !== iso ? null : ms / DAY_MS;
}

export function fromDay(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

/** Today's date where the reader is. */
export function localToday(now: Date): string {
  return fromDay(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / DAY_MS);
}

export function addMonths(iso: string, months: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, month + months, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 1 + months, Math.min(day, lastDay)))
    .toISOString()
    .slice(0, 10);
}

/** Splits whole days by weight; the largest remainders get the days left over. */
function split(total: number, weights: readonly number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum === 0) return weights.map(() => 0);
  const exact = weights.map((w) => (total * w) / sum);
  const days = exact.map(Math.floor);
  const byRemainder = exact
    .map((value, i) => ({ i, rest: value - days[i] }))
    .sort((a, b) => b.rest - a.rest || a.i - b.i);
  const left = total - days.reduce((a, b) => a + b, 0);
  for (const { i } of byRemainder.slice(0, left)) days[i] += 1;
  return days;
}

export type PlannedStep = { id: StepBefore; from: number; to: number };
export type SubmissionPlan = {
  /** passed: the date is over. ready: nothing left before submitting. tight: too few days. */
  status: "passed" | "ready" | "tight" | "ok";
  /** Days from today to the deadline. */
  days: number;
  /** Days kept free just before the deadline. */
  spare: number;
  /** Fewest days Edico plans for the steps that are left. */
  needed: number;
  /** Steps not done yet, in order; `from` and `to` count days from today. */
  steps: PlannedStep[];
};

export function planBack(
  today: string,
  deadline: string,
  done: readonly StepId[],
): SubmissionPlan | null {
  const start = toDay(today);
  const end = toDay(deadline);
  if (start === null || end === null) return null;

  const days = end - start;
  const left = STEPS_BEFORE.filter((id) => !done.includes(id));
  const fewest = left.map((id) => FEWEST_DAYS[id]);
  const needed = fewest.reduce((a, b) => a + b, 0);
  if (days < 0) return { status: "passed", days, spare: 0, needed, steps: [] };
  if (left.length === 0) return { status: "ready", days, spare: days, needed, steps: [] };

  const fits = days >= needed;
  // The free days are the first to go when the time gets short.
  const spare = fits ? Math.min(7, Math.floor(days / 10), days - needed) : 0;
  const available = days - spare;
  const extra = fits
    ? split(
        available - needed,
        left.map((id) => SHARES[id]),
      )
    : [];
  const lengths = fits ? fewest.map((min, i) => min + extra[i]) : split(available, fewest);

  let day = 0;
  const steps = left.map((id, i) => {
    const from = day;
    day += lengths[i];
    return { id, from, to: day };
  });
  return { status: fits ? "ok" : "tight", days, spare, needed, steps };
}

/** Dates after submission, if the venue runs like the two real examples in `CLOCKS`. */
export function afterSubmission(deadline: string, venue: PlanVenue) {
  const end = toDay(deadline) ?? 0;
  return venue === "conference"
    ? ({ reply: fromDay(end + CLOCKS.neurips.decision), published: null } as const)
    : ({
        reply: fromDay(end + CLOCKS.plos.firstDecision),
        published: fromDay(end + CLOCKS.plos.published),
      } as const);
}

/** Marks for the time axis: Mondays on a short plan, first days of months on a long one. */
export function axisTicks(today: string, days: number): { at: number; date: string }[] {
  const start = toDay(today);
  if (start === null || days <= 0) return [];
  const weekly = days <= 45;
  const all: { at: number; date: string }[] = [];
  for (let at = 1; at < days; at += 1) {
    const date = fromDay(start + at);
    const monday = new Date(`${date}T00:00:00Z`).getUTCDay() === 1;
    if (weekly ? monday : date.endsWith("-01")) all.push({ at, date });
  }
  const every = Math.max(1, Math.ceil(all.length / 6));
  return all.filter((_, i) => i % every === 0);
}

/** The moment a date ends "anywhere on Earth" (UTC-12), as many calls for papers count it. */
export function endOfDayAoE(deadline: string): Date | null {
  const day = toDay(deadline);
  return day === null ? null : new Date(day * DAY_MS + (23 * 60 + 59 + 12 * 60) * 60_000);
}

export type SavedPlan = { deadline: string | null; venue: PlanVenue };
export const EMPTY_PLAN: SavedPlan = { deadline: null, venue: "conference" };
export const PLAN_KEY = "edico-submission-plan";

/** Saved choices, read defensively. */
export function parsePlan(raw: string | null): SavedPlan {
  if (!raw) return EMPTY_PLAN;
  try {
    const value = JSON.parse(raw) as { deadline?: unknown; venue?: unknown } | null;
    const deadline = typeof value?.deadline === "string" ? value.deadline : null;
    return {
      deadline: toDay(deadline) === null ? null : deadline,
      venue: PLAN_VENUES.find((v) => v === value?.venue) ?? EMPTY_PLAN.venue,
    };
  } catch {
    return EMPTY_PLAN;
  }
}

export function savePlan(plan: SavedPlan): void {
  try {
    localStorage.setItem(PLAN_KEY, JSON.stringify(plan));
  } catch {
    // Storage is blocked: the plan still works, it only forgets.
  }
}

/** What a researcher profile says about the paper, as a plan; null without a usable deadline. */
export function planFromProfile(
  profile: { target_deadline?: string | null; paper_type?: string } | null,
): SavedPlan | null {
  const deadline = profile?.target_deadline ?? null;
  if (toDay(deadline) === null) return null;
  return {
    deadline,
    venue: PLAN_VENUES.find((v) => v === profile?.paper_type) ?? EMPTY_PLAN.venue,
  };
}

export type CalendarEntry = { id: StepId | "deadline"; date: string; title: string };

/** One all-day entry per step to finish, plus the deadline. */
export function calendarEntries(
  today: string,
  deadline: string,
  plan: SubmissionPlan,
  titles: { finish: (id: StepBefore) => string; deadline: string },
): CalendarEntry[] {
  const start = toDay(today) ?? 0;
  return [
    ...plan.steps.map(({ id, to }) => ({
      id,
      date: fromDay(start + to),
      title: titles.finish(id),
    })),
    { id: "deadline" as const, date: deadline, title: titles.deadline },
  ];
}

const escapeIcs = (text: string) => text.replace(/[\\;,]/g, "\\$&").replace(/\r?\n/g, "\\n");

/** RFC 5545 allows 75 bytes a line, and a character must not be cut in half. */
function foldIcs(line: string): string {
  const encoder = new TextEncoder();
  let out = "";
  let bytes = 0;
  for (const char of line) {
    const size = encoder.encode(char).length;
    if (bytes + size > 75) {
      out += "\r\n ";
      bytes = 1;
    }
    out += char;
    bytes += size;
  }
  return out;
}

/** An iCalendar file. The same step and deadline keep their UID, so importing again updates them. */
export function buildIcs(entries: readonly CalendarEntry[], deadline: string, now: Date): string {
  const compact = (iso: string) => iso.replaceAll("-", "");
  const stamp = `${now.toISOString().slice(0, 19).replace(/[-:]/g, "")}Z`;
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Edico//Submission plan//EN",
    ...entries.flatMap(({ id, date, title }) => [
      "BEGIN:VEVENT",
      `UID:${id}-${deadline}@edico-submission-plan`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${compact(date)}`,
      `DTEND;VALUE=DATE:${compact(fromDay((toDay(date) ?? 0) + 1))}`,
      `SUMMARY:${escapeIcs(title)}`,
      "TRANSP:TRANSPARENT",
      "END:VEVENT",
    ]),
    "END:VCALENDAR",
    "",
  ]
    .map(foldIcs)
    .join("\r\n");
}
