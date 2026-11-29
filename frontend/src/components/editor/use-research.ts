import { useCallback, useMemo, useRef, useState } from "react";

import { lookupReference } from "@/lib/api/citation-format-api";
import { toUserFacingMessage } from "@/lib/api/api-errors";
import { ResearchError, type ResearchWork } from "@/lib/api/research-api";
import { isBibFile, type ProjectFile } from "@/lib/project-store";
import { bibSource, workIdentifier } from "@/lib/research";
import { researchCopy } from "@/lib/research-i18n";
import type { UiLanguage } from "@/lib/researcher-profile";

// Results survive switching Tools tabs (the panel unmounts); keyed by project and section.
const resultCache = new Map<string, unknown>();

export function cachedResearchResult<T>(cacheKey: string): T | null {
  return (resultCache.get(cacheKey) as T | undefined) ?? null;
}

/** One research request with loading / error state, abort on re-run, and a per-project cache. */
export function useResearchRequest<T>(cacheKey: string, locale: UiLanguage) {
  const [result, setResultState] = useState<T | null>(
    () => (resultCache.get(cacheKey) as T | undefined) ?? null,
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const run = useCallback(
    async (request: (signal: AbortSignal) => Promise<T>) => {
      abortRef.current?.abort();
      const abort = new AbortController();
      abortRef.current = abort;
      setLoading(true);
      setError(null);
      try {
        const next = await request(abort.signal);
        if (abort.signal.aborted) return;
        resultCache.set(cacheKey, next);
        setResultState(next);
      } catch (err: unknown) {
        if (abort.signal.aborted) return;
        setError(
          err instanceof ResearchError
            ? researchCopy(locale).errors[err.code]
            : toUserFacingMessage(err, locale),
        );
      } finally {
        if (!abort.signal.aborted) setLoading(false);
      }
    },
    [cacheKey, locale],
  );

  return { result, loading, error, run };
}

export type AddState = { status: "idle" | "loading" | "done" | "error"; message?: string };

/**
 * "Add to .bib" for an OpenAlex work: the DOI / arXiv ID goes through `/citations/lookup` (the
 * registry record, not OpenAlex's), and the entry is proposed behind Accept/Reject.
 */
export function useAddWorkToBib(
  projectFiles: ProjectFile[],
  locale: UiLanguage,
  onAddBibEntry?: (path: string, entry: string, key: string) => boolean,
) {
  const t = researchCopy(locale).work;
  const [states, setStates] = useState<Record<string, AddState>>({});
  const targetBib = useMemo(
    () => projectFiles.find((f) => isBibFile(f.path))?.path ?? null,
    [projectFiles],
  );

  const add = useCallback(
    async (work: Pick<ResearchWork, "id" | "doi" | "arxiv_id">) => {
      const identifier = workIdentifier(work);
      const set = (state: AddState) => setStates((s) => ({ ...s, [work.id]: state }));
      if (!identifier) return set({ status: "error", message: t.noIdentifier });
      if (!targetBib || !onAddBibEntry) return set({ status: "error", message: t.noBibFile });
      set({ status: "loading" });
      try {
        const found = await lookupReference({
          identifier,
          bibContent: bibSource(projectFiles),
          locale,
        });
        if (!found.found) return set({ status: "error", message: t.lookupFailed });
        if (found.duplicate_key)
          return set({ status: "done", message: t.duplicate(found.duplicate_key) });
        if (found.is_retracted) return set({ status: "error", message: t.retractedWarning });
        if (onAddBibEntry(targetBib, found.bibtex, found.key))
          return set({ status: "done", message: t.proposed });
        set({ status: "error", message: t.lookupFailed });
      } catch (err: unknown) {
        set({ status: "error", message: toUserFacingMessage(err, locale) });
      }
    },
    [locale, onAddBibEntry, projectFiles, t, targetBib],
  );

  return { states, add, canAdd: Boolean(targetBib && onAddBibEntry) };
}
