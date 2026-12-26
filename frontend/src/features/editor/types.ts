export type EditorSearch = {
  projectId?: string;
};

export type MobileTab = "files" | "editor" | "preview";

export type PendingSuggestion = {
  file: string;
  originalText: string;
  suggestion: string;
  diff: string;
  flags: { code: string; message: string; severity: string }[];
  revisionId?: string;
  applyMode?: "selection" | "document";
  selectionStart?: number;
  selectionEnd?: number;
  sourceFingerprint?: string;
  /** Rebased during live editing: replace exactly the range, no clamping (see rebase-edits). */
  exact?: boolean;
};

export type PendingEdit = {
  id: string;
  file: string;
  section?: string;
  applyMode: "selection" | "document";
  originalText: string;
  replacementText: string;
  description?: string;
  flags: { code: string; message: string; severity: string }[];
  revisionId?: string;
  accepted?: boolean;
  selectionStart?: number;
  selectionEnd?: number;
  sourceFingerprint?: string;
  /** Rebased during live editing: replace exactly the range, no clamping (see rebase-edits). */
  exact?: boolean;
  /** Built in the browser (a table, "Replace all", an older version), not written by the model. */
  local?: boolean;
};

export const TOOLS_TABS = [
  "info",
  "versions",
  "citations",
  "research",
  "logic",
  "structure",
  "peerReview",
  "preflight",
  "comments",
] as const;
export type ToolsTab = (typeof TOOLS_TABS)[number];
