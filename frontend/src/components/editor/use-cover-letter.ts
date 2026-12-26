import { useCallback, useEffect, useRef, useState } from "react";

import type { CoverLetter } from "@/lib/cover-letter";
import { useStableCallback } from "@/lib/use-stable-callback";

const SAVE_AFTER_MS = 800;

export type LetterSaveState = "saved" | "saving" | "failed";

/**
 * The letter while it is being written. It is saved a moment after the last change, and at once when
 * the panel closes. `saved` is only read when the panel opens: what is typed here is newer.
 */
export function useCoverLetter({
  saved,
  onSave,
}: {
  saved: CoverLetter | null;
  onSave: (letter: CoverLetter) => Promise<unknown>;
}) {
  const [letter, setLetter] = useState(saved);
  const [saveState, setSaveState] = useState<LetterSaveState>("saved");
  const unsaved = useRef<CoverLetter | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const save = useStableCallback(() => {
    window.clearTimeout(timer.current);
    const next = unsaved.current;
    if (!next) return;
    unsaved.current = null;
    onSave(next).then(
      () => {
        if (!unsaved.current) setSaveState("saved");
      },
      () => {
        unsaved.current ??= next; // what was typed meanwhile is newer
        setSaveState("failed");
      },
    );
  });

  const change = useCallback(
    (next: CoverLetter) => {
      setLetter(next);
      setSaveState("saving");
      unsaved.current = next;
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(save, SAVE_AFTER_MS);
    },
    [save],
  );

  useEffect(() => save, [save]);

  return { letter, change, saveState, saveNow: save };
}
