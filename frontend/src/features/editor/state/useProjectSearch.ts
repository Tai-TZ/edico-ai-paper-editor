import { useCallback, useDeferredValue, useMemo, useState } from "react";
import { toast } from "sonner";

import { contentFingerprint } from "@/lib/pending-edit-utils";
import {
  replaceInProject,
  searchProject,
  stepMatch,
  type SearchMatch,
  type SearchOptions,
} from "@/lib/project-search";
import { projectSearchCopy } from "@/lib/project-search-i18n";
import type { ProjectFile } from "@/lib/project-store";
import type { UiLanguage } from "@/lib/researcher-profile";
import type { PendingEdit } from "../types";

const NO_FILES: ProjectFile[] = [];

/** The panel is mounted in the desktop and the mobile layout; only one of them is on screen. */
export const SEARCH_INPUT_ATTRIBUTE = "data-project-search-input";

function focusVisibleSearchInput() {
  const inputs = document.querySelectorAll<HTMLInputElement>(`[${SEARCH_INPUT_ATTRIBUTE}]`);
  const visible = [...inputs].find((input) => input.offsetParent !== null);
  visible?.focus();
  visible?.select();
}

export type UseProjectSearchOptions = {
  locale: UiLanguage;
  activeFile: string;
  canEdit: boolean;
  /** Every text file as it is now, unsaved typing included. */
  currentFiles: () => ProjectFile[];
  onReveal: (path: string, line: number, range: { start: number; end: number }) => void;
  proposeLocalEdits: (edits: PendingEdit[]) => void;
};

/** Find across the project; replacements are queued as pending edits, one per file. */
export function useProjectSearch({
  locale,
  activeFile,
  canEdit,
  currentFiles,
  onReveal,
  proposeLocalEdits,
}: UseProjectSearchOptions) {
  const [open, setOpen] = useState(false);
  const [query, setQueryState] = useState("");
  const [replacement, setReplacement] = useState("");
  const [options, setOptions] = useState<SearchOptions>({ caseSensitive: false, wholeWord: false });
  /** The match last gone to. */
  const [current, setCurrent] = useState<{ path: string; start: number } | null>(null);

  // Typing in the box or the paper stays responsive on a large project.
  const deferredQuery = useDeferredValue(query);
  const files = useDeferredValue(
    useMemo(() => (open ? currentFiles() : NO_FILES), [open, currentFiles]),
  );
  const result = useMemo(
    () => searchProject(files, deferredQuery, options),
    [files, deferredQuery, options],
  );
  // The search has not caught up with what was typed yet.
  const stale = deferredQuery !== query;

  const setQuery = useCallback((value: string) => {
    setQueryState(value);
    setCurrent(null);
  }, []);

  const show = useCallback(
    (selected = "") => {
      if (selected && !selected.includes("\n")) setQuery(selected);
      setOpen(true);
      requestAnimationFrame(focusVisibleSearchInput);
    },
    [setQuery],
  );
  const close = useCallback(() => setOpen(false), []);

  const reveal = useCallback(
    (path: string, match: SearchMatch) => {
      setCurrent({ path, start: match.start });
      onReveal(path, match.line, { start: match.colStart, end: match.colEnd });
    },
    [onReveal],
  );

  const step = useCallback(
    (direction: 1 | -1) => {
      // Enter pressed right after typing must act on what the box says now.
      const now = stale ? searchProject(currentFiles(), query, options) : result;
      const next = stepMatch(now, current, direction, activeFile);
      if (next) reveal(next.path, next.match);
    },
    [stale, currentFiles, query, options, activeFile, result, current, reveal],
  );

  /** Queue the replacements in one file, or everywhere. */
  const replace = useCallback(
    (path?: string) => {
      const copy = projectSearchCopy(locale);
      const scope = currentFiles().filter((file) => !path || file.path === path);
      const changes = replaceInProject(scope, query, replacement, options);
      if (!canEdit || !changes.length) return;
      proposeLocalEdits(
        changes.map((change) => ({
          id: `replace-${change.path}`,
          file: change.path,
          section: copy.editSection,
          applyMode: "document",
          originalText: change.before,
          replacementText: change.after,
          description: copy.editDescription(query, replacement, change.count),
          flags: [],
          accepted: false,
          sourceFingerprint: contentFingerprint(change.before),
        })),
      );
      const count = changes.reduce((sum, change) => sum + change.count, 0);
      toast.success(copy.queued(count, changes.length));
      // Everything found is now up for review: uncover the editor, where the changes are shown.
      if (!path) close();
    },
    [locale, currentFiles, query, replacement, options, canEdit, proposeLocalEdits, close],
  );

  return {
    open,
    show,
    close,
    query,
    setQuery,
    replacement,
    setReplacement,
    options,
    setOptions,
    result,
    stale,
    current,
    reveal,
    step,
    replace,
    canEdit,
  };
}

export type ProjectSearch = ReturnType<typeof useProjectSearch>;
