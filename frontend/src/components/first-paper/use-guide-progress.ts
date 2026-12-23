import { useCallback, useEffect, useState } from "react";

import {
  EMPTY_PROGRESS,
  PROGRESS_KEY,
  parseProgress,
  STEP_IDS,
  type GuideProgress,
  type Role,
  type StepId,
} from "@/lib/first-paper";

/** Role and finished steps, kept in this browser. The server always renders the empty state. */
export function useGuideProgress() {
  const [progress, setProgress] = useState<GuideProgress>(EMPTY_PROGRESS);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    try {
      setProgress(parseProgress(localStorage.getItem(PROGRESS_KEY)));
    } catch {
      // Storage is blocked: the guide still works, it only forgets.
    }
    setLoaded(true);
  }, []);

  const save = useCallback((next: GuideProgress) => {
    setProgress(next);
    try {
      localStorage.setItem(PROGRESS_KEY, JSON.stringify(next));
    } catch {
      // Same as above.
    }
  }, []);

  const setRole = (role: Role) => save({ ...progress, role });
  const toggleStep = (id: StepId) =>
    save({
      ...progress,
      done: STEP_IDS.filter((s) =>
        s === id ? !progress.done.includes(s) : progress.done.includes(s),
      ),
    });

  return { ...progress, loaded, setRole, toggleStep };
}
