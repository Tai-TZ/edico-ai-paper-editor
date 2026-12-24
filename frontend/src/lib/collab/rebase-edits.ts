/**
 * Keeping pending AI edits valid while a shared paper is edited live (collaboration Phase C,
 * design §7.1).
 *
 * A pending edit remembers where it applies (a selection range) and a fingerprint of the file it
 * was proposed against. Without live editing, any change to the file marks it stale. With live
 * editing, collaborators type all the time, so each change to the file moves the edit's range
 * through the change (like a Yjs relative position would) and, when the passage it replaces is
 * untouched, refreshes the fingerprint. Only a change inside that passage makes the edit stale.
 *
 * A whole-document edit is first narrowed to the smallest replace between the text it was
 * proposed against and its result, so it survives typing elsewhere too.
 */
import { contentFingerprint } from "@/lib/pending-edit-utils";

import { minimalEdit, transformPosition, type TextDelta } from "./text-diff";

export type RebasableEdit = {
  file: string;
  applyMode: "selection" | "document";
  originalText: string;
  replacementText: string;
  selectionStart?: number;
  selectionEnd?: number;
  sourceFingerprint?: string;
  exact?: boolean;
};

/** The edit's range in `before`, when it is still valid there; null when it is already stale. */
function rangeIn<T extends RebasableEdit>(edit: T, before: string): T | null {
  const fresh = !edit.sourceFingerprint || contentFingerprint(before) === edit.sourceFingerprint;
  if (edit.applyMode === "document") {
    if (!fresh) return null;
    const change = minimalEdit(before, edit.replacementText);
    if (!change) return null; // nothing left to change
    return {
      ...edit,
      applyMode: "selection",
      exact: true,
      selectionStart: change.index,
      selectionEnd: change.index + change.deleteCount,
      originalText: before.slice(change.index, change.index + change.deleteCount),
      replacementText: change.insert,
    };
  }
  const { selectionStart: start, selectionEnd: end } = edit;
  if (start != null && end != null && end >= start && end <= before.length) {
    if (before.slice(start, end) !== edit.originalText) return null;
    // An insertion has no passage to recognise, so its position only means something in that text.
    if (end === start && !(edit.exact && fresh)) return null;
    return edit;
  }
  if (!fresh || !edit.originalText) return null;
  // No range: it applies to the first occurrence (as `applySingleEdit` does), so pin that one.
  const at = before.indexOf(edit.originalText);
  if (at < 0) return null;
  // Exact, because an edit without a range was never clamped to the size of its passage.
  return {
    ...edit,
    exact: true,
    selectionStart: at,
    selectionEnd: at + edit.originalText.length,
  };
}

/**
 * The edit after a change of `path` from `before` to `after` (`delta` is the Y.Text delta).
 * Returns the same object when nothing changes for it, so callers can skip a state update.
 */
export function rebaseEdit<T extends RebasableEdit>(
  edit: T,
  path: string,
  before: string,
  after: string,
  delta: TextDelta,
): T {
  if (edit.file !== path || before === after) return edit;
  const ranged = rangeIn(edit, before);
  if (!ranged) return edit; // stale already: leave it to the stale check
  const start = transformPosition(ranged.selectionStart!, delta, "right");
  const end = Math.max(start, transformPosition(ranged.selectionEnd!, delta, "left"));
  const untouched = after.slice(start, end) === ranged.originalText;
  return {
    ...ranged,
    selectionStart: start,
    selectionEnd: end,
    // Untouched: valid against the new text. Touched: keep the old fingerprint, so it reads stale.
    sourceFingerprint: untouched ? contentFingerprint(after) : edit.sourceFingerprint,
  };
}

/** Rebase a list; returns the same array when no edit moved. */
export function rebaseEdits<T extends RebasableEdit>(
  edits: T[],
  path: string,
  before: string,
  after: string,
  delta: TextDelta,
): T[] {
  let changed = false;
  const next = edits.map((edit) => {
    const moved = rebaseEdit(edit, path, before, after, delta);
    if (moved !== edit) changed = true;
    return moved;
  });
  return changed ? next : edits;
}
