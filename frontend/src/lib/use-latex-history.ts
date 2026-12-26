import { useState } from "react";

import { minimalEdit } from "@/lib/collab/text-diff";

/** What is typed without a pause this long is undone in one go. */
const PAUSE_MS = 400;

/** Undo history bounds; past either one the oldest snapshots are dropped. */
export const HISTORY_LIMITS = {
  maxEntries: 200,
  /** Total characters across snapshots (~40 MB of UTF-16). */
  maxChars: 20_000_000,
};

/**
 * Append `value` after `index` (discarding the redo branch) and trim the oldest snapshots so the
 * history stays within `limits`. The newest snapshot is always kept. Returns null when `value`
 * equals the current snapshot.
 */
export function appendHistorySnapshot(
  history: readonly string[],
  index: number,
  value: string,
  limits: { maxEntries: number; maxChars: number } = HISTORY_LIMITS,
): { history: string[]; index: number } | null {
  const next = history.slice(0, index + 1);
  if (next[next.length - 1] === value) return null;
  next.push(value);

  let totalChars = 0;
  for (const snapshot of next) totalChars += snapshot.length;
  let drop = 0;
  while (
    next.length - drop > 1 &&
    (next.length - drop > limits.maxEntries || totalChars > limits.maxChars)
  ) {
    totalChars -= next[drop].length;
    drop += 1;
  }

  const trimmed = drop > 0 ? next.slice(drop) : next;
  return { history: trimmed, index: trimmed.length - 1 };
}

/** The undo history of one text: the steps, and what was typed since the last of them. */
export function createTextHistory(initial: string) {
  let steps = [initial];
  let index = 0;
  /** The text as it is now; while someone types, not a step yet. */
  let text = initial;
  let pause: ReturnType<typeof setTimeout> | undefined;

  const endStep = () => {
    const next = appendHistorySnapshot(steps, index, text);
    if (next) ({ history: steps, index } = next);
  };
  const goTo = (step: number) => {
    index = Math.max(0, Math.min(step, steps.length - 1));
    text = steps[index];
  };

  return {
    read: () => ({
      text,
      canUndo: index > 0 || text !== steps[index],
      canRedo: index < steps.length - 1 && text === steps[index],
    }),
    type(value: string) {
      text = value;
      clearTimeout(pause);
      pause = setTimeout(endStep, PAUSE_MS);
    },
    /** A change that is a step of its own, such as an accepted edit. */
    record(value: string) {
      endStep();
      text = value;
      endStep();
    },
    undo() {
      endStep();
      goTo(index - 1);
    },
    redo() {
      endStep();
      goTo(index + 1);
    },
    /** Another text, such as another file: nothing to undo. */
    reset(value: string) {
      steps = [value];
      goTo(0);
    },
  };
}

/**
 * Where an undo or redo that made `after` of `before` leaves the caret: behind what it changed, or
 * null when that is nothing. Among equal letters or empty lines the texts do not tell which one
 * changed; the caret does when it stands right behind it.
 */
export function caretAfterStep(before: string, after: string, caret: number): number | null {
  const rest = before.slice(caret);
  const same = after.endsWith(rest) ? rest.length : 0;
  const edit = minimalEdit(
    before.slice(0, before.length - same),
    after.slice(0, after.length - same),
  );
  return edit && edit.index + edit.insert.length;
}

export function useLatexHistory(initial = "") {
  const [latex, setLatexState] = useState(initial);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  const [actions] = useState(() => {
    const history = createTextHistory(initial);
    const show = () => {
      const now = history.read();
      setLatexState(now.text);
      setCanUndo(now.canUndo);
      setCanRedo(now.canRedo);
    };
    return {
      setLatex(value: string) {
        history.type(value);
        show();
      },
      resetHistory(value: string) {
        history.reset(value);
        show();
      },
      recordNow(value: string) {
        history.record(value);
        show();
      },
      undo() {
        history.undo();
        show();
      },
      redo() {
        history.redo();
        show();
      },
    };
  });

  return { latex, canUndo, canRedo, ...actions };
}
