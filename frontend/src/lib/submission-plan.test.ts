import { describe, expect, it } from "vitest";

import { STEP_IDS } from "@/lib/first-paper";
import {
  addMonths,
  afterSubmission,
  axisTicks,
  buildIcs,
  calendarEntries,
  EMPTY_PLAN,
  endOfDayAoE,
  fromDay,
  localToday,
  parsePlan,
  planBack,
  planFromProfile,
  STEPS_AFTER,
  STEPS_BEFORE,
  toDay,
} from "@/lib/submission-plan";

const TODAY = "2026-12-24";
const inDays = (n: number) => fromDay(toDay(TODAY)! + n);

describe("dates", () => {
  it("reads real calendar dates only", () => {
    expect(fromDay(toDay("2028-02-29")!)).toBe("2028-02-29");
    for (const bad of ["2027-02-29", "2027-02-30", "2027-13-01", "6/5/2027", "", null])
      expect(toDay(bad)).toBeNull();
  });

  it("takes today from the reader's own clock", () => {
    expect(localToday(new Date(2027, 0, 5, 0, 1))).toBe("2027-01-05");
    expect(localToday(new Date(2027, 0, 5, 23, 59))).toBe("2027-01-05");
  });

  it("adds months without spilling into the next one", () => {
    expect(addMonths("2026-12-24", 3)).toBe("2027-03-24");
    expect(addMonths("2027-01-31", 1)).toBe("2027-02-28");
    expect(addMonths("2026-11-30", 3)).toBe("2027-02-28");
  });

  it("ends a date at 11:59 UTC of the next day, anywhere on Earth", () => {
    expect(endOfDayAoE("2026-05-06")?.toISOString()).toBe("2026-05-07T11:59:00.000Z");
    expect(endOfDayAoE("soon")).toBeNull();
  });
});

describe("planBack", () => {
  it("covers every guide step once, before or after the deadline", () => {
    expect([...STEPS_BEFORE, ...STEPS_AFTER]).toEqual([...STEP_IDS]);
  });

  it("fills the days without gaps, whatever is done and however long it is", () => {
    for (let days = 0; days <= 400; days += 1) {
      for (const done of [[], ["question", "read"], ["work"], STEPS_BEFORE.slice(0, 5)] as const) {
        const plan = planBack(TODAY, inDays(days), done)!;
        let day = 0;
        for (const step of plan.steps) {
          expect(step.from).toBe(day);
          expect(step.to).toBeGreaterThanOrEqual(step.from);
          day = step.to;
        }
        expect(day + plan.spare).toBe(days);
        expect(plan.steps.map((s) => s.id)).toEqual(
          STEPS_BEFORE.filter((id) => !(done as readonly string[]).includes(id)),
        );
      }
    }
  });

  it("gives the work the most days and keeps a week free", () => {
    const plan = planBack(TODAY, inDays(90), [])!;
    expect(plan).toMatchObject({ status: "ok", days: 90, spare: 7, needed: 35 });
    const length = Object.fromEntries(plan.steps.map((s) => [s.id, s.to - s.from]));
    expect(length).toEqual({ question: 4, read: 12, work: 33, venue: 3, write: 23, check: 8 });
  });

  it("moves the days of a finished step to the others", () => {
    const all = planBack(TODAY, inDays(90), [])!;
    const some = planBack(TODAY, inDays(90), ["question", "read"])!;
    const work = (p: typeof all) => p.steps.find((s) => s.id === "work")!;
    expect(work(some).from).toBe(0);
    expect(work(some).to - work(some).from).toBeGreaterThan(work(all).to - work(all).from);
  });

  it("says when the time is too short, over, or no longer needed", () => {
    // The free days shrink first, so "tight" always means fewer days than needed.
    expect(planBack(TODAY, inDays(37), [])).toMatchObject({ status: "ok", spare: 2, needed: 35 });
    expect(planBack(TODAY, inDays(35), [])).toMatchObject({ status: "ok", spare: 0 });
    expect(planBack(TODAY, inDays(34), [])).toMatchObject({ status: "tight", spare: 0 });
    expect(planBack(TODAY, TODAY, [])?.status).toBe("tight");
    expect(planBack(TODAY, inDays(-1), [])).toMatchObject({ status: "passed", steps: [] });
    expect(planBack(TODAY, inDays(5), [...STEPS_BEFORE])).toMatchObject({
      status: "ready",
      spare: 5,
    });
    expect(planBack(TODAY, "someday", [])).toBeNull();
  });
});

describe("after submission", () => {
  it("follows the two sourced examples", () => {
    // The real NeurIPS 2026 dates: due 6 May, authors told on 24 September.
    expect(afterSubmission("2026-05-06", "conference")).toEqual({
      reply: "2026-09-24",
      published: null,
    });
    expect(afterSubmission("2027-01-01", "journal")).toEqual({
      reply: "2027-02-15",
      published: "2027-07-24",
    });
  });
});

describe("axisTicks", () => {
  it("marks Mondays on a short plan and months on a long one", () => {
    expect(axisTicks(TODAY, 20).map((t) => t.date)).toEqual([
      "2026-12-28",
      "2027-01-04",
      "2027-01-11",
    ]);
    expect(axisTicks(TODAY, 90).map((t) => t.date)).toEqual([
      "2027-01-01",
      "2027-02-01",
      "2027-03-01",
    ]);
    expect(axisTicks(TODAY, 0)).toEqual([]);
  });

  it("never crowds the axis", () => {
    for (const days of [45, 46, 200, 400, 2000])
      expect(axisTicks(TODAY, days).length).toBeLessThanOrEqual(6);
  });
});

describe("parsePlan", () => {
  it("keeps valid choices and drops the rest", () => {
    expect(parsePlan('{"deadline":"2027-05-06","venue":"journal"}')).toEqual({
      deadline: "2027-05-06",
      venue: "journal",
    });
    expect(parsePlan('{"deadline":"2027-02-30","venue":"moon"}')).toEqual(EMPTY_PLAN);
    for (const raw of [null, "", "null", "[]", "{", '"x"'])
      expect(parsePlan(raw)).toEqual(EMPTY_PLAN);
  });
});

describe("planFromProfile", () => {
  it("takes the deadline, and the venue when the plan knows it", () => {
    const target_deadline = "2027-02-20";
    expect(planFromProfile({ target_deadline, paper_type: "journal" })).toEqual({
      deadline: target_deadline,
      venue: "journal",
    });
    expect(planFromProfile({ target_deadline, paper_type: "thesis" })?.venue).toBe("conference");
    expect(planFromProfile({ target_deadline: null, paper_type: "journal" })).toBeNull();
    expect(planFromProfile(null)).toBeNull();
  });
});

describe("buildIcs", () => {
  const deadline = inDays(90);
  const plan = planBack(TODAY, deadline, ["question"])!;
  const entries = calendarEntries(TODAY, deadline, plan, {
    finish: (id) =>
      `Xong bước: ${id}; kiểm tra lại, rồi chuyển sang bước tiếp theo của bài báo này`,
    deadline: "Hạn nộp",
  });
  const ics = buildIcs(entries, deadline, new Date("2026-12-24T01:02:03.456Z"));

  it("has one all-day entry per step left, plus the deadline", () => {
    expect(entries.map((e) => e.id)).toEqual([...STEPS_BEFORE.slice(1), "deadline"]);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(6);
    expect(ics).toContain("DTSTAMP:20261224T010203Z");
    expect(ics).toContain("DTSTART;VALUE=DATE:20270324\r\nDTEND;VALUE=DATE:20270325");
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
  });

  it("escapes text and folds long lines at 75 bytes without cutting a letter", () => {
    const lines = ics.split("\r\n");
    for (const line of lines) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    expect(ics.replaceAll("\r\n ", "")).toContain(
      "SUMMARY:Xong bước: read\\; kiểm tra lại\\, rồi chuyển sang bước tiếp theo của bài báo này",
    );
  });
});
