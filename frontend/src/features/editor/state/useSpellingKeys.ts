import { useEffect } from "react";

import { isOtherEditableTarget } from "@/lib/editable-target";
import { isMac, isNextMisspellingShortcut } from "@/lib/shortcut-keys";
import { useLatestRef } from "@/lib/use-latest-ref";

/** Ctrl+' (Command on a Mac) goes to the next misspelled word. */
export function useSpellingKeys(goToNext: () => void) {
  const goToNextRef = useLatestRef(goToNext);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isNextMisspellingShortcut(event, isMac()) || isOtherEditableTarget(event.target)) return;
      event.preventDefault();
      if (!event.repeat) goToNextRef.current();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [goToNextRef]);
}
