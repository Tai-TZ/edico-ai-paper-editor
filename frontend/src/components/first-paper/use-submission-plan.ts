import { useEffect, useState } from "react";

import { getCachedProfile } from "@/lib/researcher-profile";
import {
  EMPTY_PLAN,
  localToday,
  parsePlan,
  PLAN_KEY,
  planFromProfile,
  savePlan,
  toDay,
  type PlanVenue,
} from "@/lib/submission-plan";

/**
 * The chosen deadline and venue, kept in this browser. Someone signed in who has a deadline in
 * their profile starts from that one. `today` is null until the page runs in the browser, because
 * the server does not know the reader's date.
 */
export function useSubmissionPlan() {
  const [today, setToday] = useState<string | null>(null);
  // What the date field holds; while a year is being typed it can be an impossible date.
  const [text, setText] = useState("");
  const [venue, setVenueState] = useState<PlanVenue>(EMPTY_PLAN.venue);

  useEffect(() => {
    const now = localToday(new Date());
    let saved = EMPTY_PLAN;
    try {
      saved = parsePlan(localStorage.getItem(PLAN_KEY));
    } catch {
      // Storage is blocked: the plan still works, it only forgets.
    }
    if (!saved.deadline) {
      const profile = planFromProfile(getCachedProfile());
      // ISO dates sort like the calendar; an old deadline would only show "passed".
      if (profile?.deadline && profile.deadline >= now) saved = profile;
    }
    setText(saved.deadline ?? "");
    setVenueState(saved.venue);
    setToday(now);
  }, []);

  const deadline = toDay(text) === null ? null : text;

  const setDeadline = (next: string) => {
    setText(next);
    savePlan({ deadline: toDay(next) === null ? null : next, venue });
  };
  const setVenue = (next: PlanVenue) => {
    setVenueState(next);
    savePlan({ deadline, venue: next });
  };

  return { today, text, deadline, venue, setDeadline, setVenue };
}
