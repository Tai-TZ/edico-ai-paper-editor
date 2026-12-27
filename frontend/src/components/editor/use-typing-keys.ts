import { useEffect, useId, useRef, type KeyboardEvent, type RefObject } from "react";
import { toast } from "sonner";

import { useLocale } from "@/components/locale-context";
import { editorCopy } from "@/lib/editor-i18n";
import {
  erasePair,
  indent,
  newLine,
  outdent,
  toggleComment,
  toggleStyle,
  typePair,
  type TextState,
} from "@/lib/latex-typing";
import { isTexFile } from "@/lib/project-store";
import { editingActionOf, isMac, type EditingAction } from "@/lib/shortcut-keys";
import { useStableCallback } from "@/lib/use-stable-callback";

const HELD_KEYS = new Set(["Shift", "Control", "Alt", "Meta"]);

/** What an input method sends for a key it handles itself. */
const HANDLED_BY_INPUT_METHOD = 229;

/**
 * The editing keys of the LaTeX field: bold, italic, comments, indentation, lists and pairs of
 * braces. What they do to the text is in `lib/latex-typing.ts`.
 */
export function useTypingKeys({
  textareaRef,
  file,
  readOnly,
  write: writeText,
}: {
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  /** Commands and lists are for .tex files; indentation and braces for all. */
  file: string | undefined;
  readOnly: boolean;
  /** Puts the text and its selection in the field; may do so by typing. */
  write: (next: TextState) => void;
}) {
  const { locale } = useLocale();
  const copy = editorCopy(locale).typing;
  const hintId = useId();
  /** Esc was the last key: the next Tab leaves the field, for those who have no mouse. */
  const leavingRef = useRef(false);
  const isTex = file === undefined || isTexFile(file);

  /** Our own typing sends `beforeinput` too. */
  const writingRef = useRef(false);
  const write = (next: TextState) => {
    writingRef.current = true;
    try {
      writeText(next);
    } finally {
      writingRef.current = false;
    }
  };

  const readState = (): TextState | null => {
    const ta = textareaRef.current;
    if (!ta || readOnly) return null;
    return { text: ta.value, start: ta.selectionStart, end: ta.selectionEnd };
  };

  const run = (action: EditingAction) => {
    const state = readState();
    if (!state || !isTex) return;
    const next = action === "comment" ? toggleComment(state) : toggleStyle(state, action);
    if (next === "no") toast.info(copy.cannotStyle);
    else if (next) write(next);
  };

  /** True when the key was used and the editor must ignore it. */
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): boolean => {
    const { key, nativeEvent } = event;
    if (nativeEvent.isComposing || nativeEvent.keyCode === HANDLED_BY_INPUT_METHOD) return false;
    const leaves = leavingRef.current;
    if (!HELD_KEYS.has(key)) leavingRef.current = key === "Escape";

    const state = readState();
    if (!state) return false;
    const action = isTex ? editingActionOf(event, isMac()) : null;
    if (action) {
      event.preventDefault();
      if (!event.repeat) run(action);
      return true;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return false;

    if (key === "Tab" && !leaves) {
      event.preventDefault();
      const next = event.shiftKey ? outdent(state) : indent(state);
      if (next) write(next);
      return true;
    }
    if (key === "Enter" && isTex) {
      const next = newLine(state, event.shiftKey);
      if (!next) return false;
      event.preventDefault();
      write(next);
      return true;
    }
    return false;
  };

  // What is typed, not the key it is typed with: keyboards have the braces in other places, and
  // those for Vietnamese type letters with them.
  const onBeforeInput = useStableCallback((event: InputEvent) => {
    if (writingRef.current || event.isComposing || !event.cancelable) return;
    const { inputType, data } = event;
    const types = inputType === "insertText" && data?.length === 1;
    if (!types && inputType !== "deleteContentBackward") return;
    const state = readState();
    const next = state && (types ? typePair(state, data) : erasePair(state));
    if (!next) return;
    event.preventDefault();
    write(next);
  });
  useEffect(() => {
    const ta = textareaRef.current;
    ta?.addEventListener("beforeinput", onBeforeInput);
    return () => ta?.removeEventListener("beforeinput", onBeforeInput);
  }, [textareaRef, onBeforeInput]);

  return { copy, hintId, run, write, onKeyDown };
}
