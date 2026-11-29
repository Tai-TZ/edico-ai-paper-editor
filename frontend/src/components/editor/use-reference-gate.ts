import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { toUserFacingMessage } from "@/lib/api/api-errors";
import {
  checkReferenceGate,
  ResearchError,
  type ReferenceGateResponse,
} from "@/lib/api/research-api";
import { contentFingerprint } from "@/lib/pending-edit-utils";
import type { ProjectFile } from "@/lib/project-store";
import { bibSource, manuscriptSource } from "@/lib/research";
import { researchCopy } from "@/lib/research-i18n";
import type { UiLanguage } from "@/lib/researcher-profile";
import { useLatestRef } from "@/lib/use-latest-ref";

// One report per manuscript + bibliography state: reopening Export without edits does not re-check.
const reports = new Map<string, ReferenceGateResponse>();

const CITE_RE = /\\[A-Za-z]*cite[A-Za-z]*\*?\s*(?:\[[^\]]*\]\s*){0,2}\{/i;

export type ReferenceGate = {
  report: ReferenceGateResponse | null;
  loading: boolean;
  error: string | null;
  hasCitations: boolean;
  run: () => void;
};

/**
 * The reference safety gate for the Export dialog. While `open`, it checks the current sources once
 * (cached by content), so the author sees retracted / unfindable references before downloading.
 */
export function useReferenceGate({
  files,
  mainFile,
  open,
  locale,
}: {
  files: ProjectFile[] | null;
  mainFile: string;
  open: boolean;
  locale: UiLanguage;
}): ReferenceGate {
  const input = useMemo(() => {
    if (!files) return null;
    const latex = manuscriptSource(files, mainFile);
    const bib = bibSource(files);
    return { latex, bib, fingerprint: contentFingerprint(`${latex}\u0000${bib}`) };
  }, [files, mainFile]);
  const hasCitations = Boolean(input && CITE_RE.test(input.latex));
  const [, setVersion] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<{ fingerprint: string; message: string } | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const run = useCallback(() => {
    if (!input || !hasCitations) return;
    abortRef.current?.abort();
    const abort = new AbortController();
    abortRef.current = abort;
    setLoading(true);
    setError(null);
    checkReferenceGate({
      latexContent: input.latex,
      bibContent: input.bib,
      locale,
      signal: abort.signal,
    })
      .then((report) => {
        if (abort.signal.aborted) return;
        reports.set(input.fingerprint, report);
        setVersion((v) => v + 1);
      })
      .catch((err: unknown) => {
        if (abort.signal.aborted) return;
        setError({
          fingerprint: input.fingerprint,
          message:
            err instanceof ResearchError
              ? researchCopy(locale).errors[err.code]
              : toUserFacingMessage(err, locale),
        });
      })
      .finally(() => {
        if (!abort.signal.aborted) setLoading(false);
      });
  }, [hasCitations, input, locale]);

  const runRef = useLatestRef(run);
  const fingerprint = input?.fingerprint ?? "";
  const failedHere = error?.fingerprint === fingerprint;
  useEffect(() => {
    if (open && fingerprint && hasCitations && !reports.has(fingerprint) && !failedHere) {
      runRef.current();
    }
  }, [open, fingerprint, hasCitations, failedHere, runRef]);
  useEffect(() => () => abortRef.current?.abort(), []);

  return {
    report: fingerprint ? (reports.get(fingerprint) ?? null) : null,
    loading,
    error: failedHere ? (error?.message ?? null) : null,
    hasCitations,
    run,
  };
}
