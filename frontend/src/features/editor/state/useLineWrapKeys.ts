import { useEffect } from "react";

import { isOtherEditableTarget } from "@/lib/editable-target";
import { toggleLineWrap } from "@/lib/line-wrap";
import { isLineWrapShortcut } from "../palette/shortcut";

/** Alt+Z turns the wrapping of long lines on and off. */
export function useLineWrapKeys() {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isLineWrapShortcut(event) || isOtherEditableTarget(event.target)) return;
      event.preventDefault();
      if (!event.repeat) toggleLineWrap();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
