import type { InlineSuggestionInput } from "@/lib/inline-suggestion";
import type { PendingEdit, PendingSuggestion } from "../types";

export function toInlineSuggestion(
  pendingEdits: PendingEdit[] | null | undefined,
  activeEditId: string | null | undefined,
  pendingSuggestion: PendingSuggestion | null | undefined,
  /** When given, an edit for any other file is not drawn over this one (it would read as a rewrite). */
  activeFile?: string,
  mainFile?: string,
): InlineSuggestionInput | null {
  const forOtherFile = (file: string | undefined) =>
    activeFile !== undefined && (file || mainFile || activeFile) !== activeFile;
  const withSelectionScope = (input: {
    originalText: string;
    suggestion: string;
    applyMode?: "selection" | "document";
    selectionStart?: number;
    selectionEnd?: number;
    exact?: boolean;
  }) => {
    const hasAnchor =
      input.selectionStart != null &&
      input.selectionEnd != null &&
      input.selectionEnd > input.selectionStart;
    return hasAnchor ? { ...input, applyMode: "selection" as const } : input;
  };

  if (pendingEdits?.length) {
    const edit = pendingEdits.find((e) => e.id === activeEditId) ?? pendingEdits[0];
    if (forOtherFile(edit.file)) return null;
    return withSelectionScope({
      originalText: edit.originalText,
      suggestion: edit.replacementText,
      applyMode: edit.applyMode,
      selectionStart: edit.selectionStart,
      selectionEnd: edit.selectionEnd,
      exact: edit.exact,
    });
  }
  if (pendingSuggestion) {
    if (forOtherFile(pendingSuggestion.file)) return null;
    return withSelectionScope({
      originalText: pendingSuggestion.originalText,
      suggestion: pendingSuggestion.suggestion,
      applyMode: pendingSuggestion.applyMode,
      selectionStart: pendingSuggestion.selectionStart,
      selectionEnd: pendingSuggestion.selectionEnd,
      exact: pendingSuggestion.exact,
    });
  }
  return null;
}
