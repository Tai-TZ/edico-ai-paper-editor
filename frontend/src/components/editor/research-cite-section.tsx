import { Loader2, Quote, X } from "lucide-react";
import { useEffect, useState } from "react";

import { useLocale } from "@/components/locale-context";
import { lookupReference } from "@/lib/api/citation-format-api";
import { toUserFacingMessage } from "@/lib/api/api-errors";
import {
  ResearchError,
  suggestCitations,
  type CiteSuggestion,
  type CiteSuggestionsResponse,
} from "@/lib/api/research-api";
import { preferredCiteCommand, type CiteCommand, type CiteTarget } from "@/lib/cite-insert";
import { isBibFile, type ProjectFile } from "@/lib/project-store";
import { bibSource, manuscriptSource, workIdentifier } from "@/lib/research";
import { researchCopy } from "@/lib/research-i18n";
import { useLatestRef } from "@/lib/use-latest-ref";
import { YearFilter } from "./research-controls";
import { ResearchWorkCard } from "./research-work-card";

export type CiteWorkHandler = (
  target: CiteTarget,
  key: string,
  command: CiteCommand,
  bib: { path: string; entry: string } | null,
) => "proposed" | "stale";

type CiteState = { status: "loading" | "done" | "error"; message?: string };

const CITE_BTN =
  "inline-flex items-center gap-1 rounded bg-primary px-2 py-0.5 text-[10px] font-medium text-primary-foreground transition hover:bg-primary/90 disabled:opacity-50";

/** "Cite this sentence": papers for the selected claim; Cite proposes the \cite and the .bib entry. */
export function ResearchCiteSection({
  projectFiles,
  mainFile,
  target,
  onCiteWork,
  onClear,
}: {
  projectFiles: ProjectFile[];
  mainFile: string;
  target: CiteTarget | null;
  onCiteWork?: CiteWorkHandler;
  onClear?: () => void;
}) {
  const { locale } = useLocale();
  const copy = researchCopy(locale);
  const t = copy.cite;
  const [fromYear, setFromYear] = useState<number | null>(null);
  const [result, setResult] = useState<CiteSuggestionsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [states, setStates] = useState<Record<string, CiteState>>({});

  const search = useLatestRef((signal: AbortSignal) => {
    if (!target) return;
    setLoading(true);
    setError(null);
    setResult(null);
    setStates({});
    suggestCitations({
      sentence: target.text,
      context: target.context,
      bibContent: bibSource(projectFiles),
      fromYear,
      locale,
      signal,
    })
      .then((next) => {
        if (!signal.aborted) setResult(next);
      })
      .catch((err: unknown) => {
        if (signal.aborted) return;
        setError(
          err instanceof ResearchError ? copy.errors[err.code] : toUserFacingMessage(err, locale),
        );
      })
      .finally(() => {
        if (!signal.aborted) setLoading(false);
      });
  });

  // A new selection (or year filter) runs a new search; leaving aborts the one in flight.
  useEffect(() => {
    if (!target) return;
    const abort = new AbortController();
    search.current(abort.signal);
    return () => abort.abort();
  }, [target, fromYear, search]);

  const cite = async (work: CiteSuggestion) => {
    if (!target || !onCiteWork) return;
    const set = (state: CiteState) => setStates((s) => ({ ...s, [work.id]: state }));
    const command = preferredCiteCommand(manuscriptSource(projectFiles, mainFile));
    const propose = (key: string, bib: { path: string; entry: string } | null) =>
      set(
        onCiteWork(target, key, command, bib) === "stale"
          ? { status: "error", message: t.stale }
          : { status: "done", message: t.proposed },
      );
    if (work.in_bib_key) return propose(work.in_bib_key, null);
    const identifier = workIdentifier(work);
    if (!identifier) return set({ status: "error", message: copy.work.noIdentifier });
    set({ status: "loading" });
    try {
      const found = await lookupReference({
        identifier,
        bibContent: bibSource(projectFiles),
        locale,
      });
      if (!found.found) return set({ status: "error", message: copy.work.lookupFailed });
      if (found.is_retracted) return set({ status: "error", message: copy.work.retractedWarning });
      if (found.duplicate_key) return propose(found.duplicate_key, null);
      const bibPath = projectFiles.find((f) => isBibFile(f.path))?.path;
      if (!bibPath) return set({ status: "error", message: copy.work.noBibFile });
      propose(found.key, { path: bibPath, entry: found.bibtex });
    } catch (err: unknown) {
      set({ status: "error", message: toUserFacingMessage(err, locale) });
    }
  };

  return (
    <section aria-labelledby="research-cite-title">
      <div className="flex items-start justify-between gap-2">
        <h3 id="research-cite-title" className="text-sm font-semibold text-foreground">
          {t.title}
        </h3>
        {target && onClear ? (
          <button
            type="button"
            onClick={onClear}
            className="inline-flex items-center gap-1 rounded text-[11px] text-muted-foreground hover:text-foreground"
          >
            <X className="h-3 w-3" aria-hidden />
            {t.clear}
          </button>
        ) : null}
      </div>
      <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">{t.description}</p>

      {!target ? (
        <p className="mt-3 rounded-md border border-dashed border-border px-3 py-2 text-[11px] text-muted-foreground">
          {t.hint}
        </p>
      ) : (
        <div className="mt-3 space-y-3">
          <figure className="rounded-md bg-muted/40 px-3 py-2">
            <figcaption className="flex items-center gap-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
              <Quote className="h-3 w-3" aria-hidden />
              {t.sentenceLabel} · {target.file}
            </figcaption>
            <blockquote className="mt-1 line-clamp-4 font-mono text-[11px] leading-relaxed text-foreground">
              {target.text}
            </blockquote>
          </figure>
          <div className="flex items-center justify-between gap-2">
            {result ? (
              <p className="min-w-0 truncate text-[10px] text-muted-foreground">
                {t.searchedFor(result.query)}
              </p>
            ) : (
              <span />
            )}
            <YearFilter id="research-cite-year" value={fromYear} onChange={setFromYear} />
          </div>
          {loading ? (
            <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
              {copy.running}
            </p>
          ) : null}
          {error ? (
            <p className="text-[11px] text-destructive" role="alert">
              {error}
            </p>
          ) : null}
          {result && !loading ? (
            result.works.length ? (
              <ul className="space-y-2" aria-live="polite">
                {result.works.map((work) => {
                  const state = states[work.id];
                  return (
                    <ResearchWorkCard
                      key={work.id}
                      work={work}
                      inBibKey={work.in_bib_key}
                      canAdd={false}
                      onAdd={() => undefined}
                      addState={
                        state?.message
                          ? {
                              status: state.status === "error" ? "error" : "done",
                              message: state.message,
                            }
                          : undefined
                      }
                      badge={
                        <span className="shrink-0 rounded-full border border-border bg-muted px-2 py-0.5 text-[10px] text-muted-foreground">
                          {t.match(Math.round(work.similarity * 100))}
                        </span>
                      }
                      primaryAction={
                        <button
                          type="button"
                          className={CITE_BTN}
                          disabled={!onCiteWork || state?.status === "loading"}
                          onClick={() => void cite(work)}
                        >
                          {state?.status === "loading" ? (
                            <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
                          ) : (
                            <Quote className="h-3 w-3" aria-hidden />
                          )}
                          {state?.status === "loading"
                            ? t.working
                            : work.in_bib_key
                              ? t.citeExisting(work.in_bib_key)
                              : t.cite}
                        </button>
                      }
                    >
                      {work.shared_terms.length ? (
                        <p className="mt-1 text-[10px] text-muted-foreground">
                          {copy.related.shared}:{" "}
                          {work.shared_terms.map((term) => (
                            <span
                              key={term}
                              className="mr-1 inline-block rounded bg-muted px-1 py-0.5 text-foreground/80"
                            >
                              {term}
                            </span>
                          ))}
                        </p>
                      ) : null}
                      {work.abstract_snippet ? (
                        <p className="mt-1 line-clamp-3 text-[10px] leading-relaxed text-muted-foreground">
                          {work.abstract_snippet}
                        </p>
                      ) : null}
                    </ResearchWorkCard>
                  );
                })}
              </ul>
            ) : (
              <p className="text-[11px] text-muted-foreground">{t.empty}</p>
            )
          ) : null}
        </div>
      )}
    </section>
  );
}
