import { BellRing, Loader2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { useLocale } from "@/components/locale-context";
import {
  findRelatedWork,
  ResearchError,
  watchRelated,
  type OverlapLevel,
  type ResearchRelatedResponse,
} from "@/lib/api/research-api";
import { toUserFacingMessage } from "@/lib/api/api-errors";
import type { ProjectFile } from "@/lib/project-store";
import {
  bibSource,
  compactCount,
  isCheckDue,
  manuscriptSource,
  mergeWatch,
  snapshotFromRelated,
  type ResearchSnapshot,
} from "@/lib/research";
import { useLatestRef } from "@/lib/use-latest-ref";
import { researchCopy } from "@/lib/research-i18n";
import { RunButton, YearBars, YearFilter } from "./research-controls";
import { ResearchWorkCard } from "./research-work-card";
import { useAddWorkToBib, useResearchRequest } from "./use-research";

const OVERLAP_STYLE: Record<OverlapLevel, string> = {
  high: "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300",
  moderate: "border-sky-500/30 bg-sky-500/10 text-sky-800 dark:text-sky-300",
  low: "border-border bg-muted text-muted-foreground",
};

type RelatedSectionProps = {
  projectId: string;
  projectFiles: ProjectFile[];
  mainFile: string;
  onAddBibEntry?: (path: string, entry: string, key: string) => boolean;
  onResult?: (result: ResearchRelatedResponse) => void;
  /** The search saved on the paper; when given, it is what the section shows and updates. */
  snapshot?: ResearchSnapshot | null;
  onSnapshotChange?: (snapshot: ResearchSnapshot) => void;
};

/** Related work and overlap: the closest published papers to the manuscript. */
export function ResearchRelatedSection({
  projectId,
  projectFiles,
  mainFile,
  onAddBibEntry,
  onResult,
  snapshot = null,
  onSnapshotChange,
}: RelatedSectionProps) {
  const { locale } = useLocale();
  const copy = researchCopy(locale);
  const t = copy.related;
  const [query, setQuery] = useState("");
  const [fromYear, setFromYear] = useState<number | null>(null);
  const [onlyUncited, setOnlyUncited] = useState(false);
  const {
    result: lastResult,
    loading,
    error,
    run,
  } = useResearchRequest<ResearchRelatedResponse>(`${projectId}:related`, locale);
  const result = snapshot?.related ?? lastResult;
  const newIds = useMemo(() => new Set(snapshot?.newIds ?? []), [snapshot]);
  const adder = useAddWorkToBib(projectFiles, locale, onAddBibEntry);

  const search = () =>
    void run(async (signal) => {
      const next = await findRelatedWork({
        latexContent: manuscriptSource(projectFiles, mainFile),
        bibContent: bibSource(projectFiles),
        query,
        fromYear,
        locale,
        signal,
      });
      onResult?.(next);
      onSnapshotChange?.(snapshotFromRelated(next, query, new Date()));
      return next;
    });

  // "New since the last check": one request, results merged into the saved search.
  const [watch, setWatch] = useState<{
    loading: boolean;
    message?: string;
    error?: boolean;
    auto?: boolean;
  }>({ loading: false });
  const checkNew = useLatestRef(async (auto: boolean) => {
    if (!snapshot || !onSnapshotChange) return;
    setWatch({ loading: true });
    try {
      const found = await watchRelated({
        latexContent: manuscriptSource(projectFiles, mainFile),
        bibContent: bibSource(projectFiles),
        query: snapshot.query,
        since: snapshot.lastChecked,
        seenIds: snapshot.seenIds,
        locale,
      });
      const merged = mergeWatch(snapshot, found, new Date());
      onSnapshotChange(merged);
      setWatch({
        loading: false,
        auto,
        message: merged.newIds.length
          ? t.newSince(merged.newIds.length, snapshot.lastChecked)
          : t.noneSince(snapshot.lastChecked),
      });
    } catch (err: unknown) {
      setWatch({
        loading: false,
        error: true,
        message:
          err instanceof ResearchError ? copy.errors[err.code] : toUserFacingMessage(err, locale),
      });
    }
  });
  // Opening the tab more than a week after the last check checks once, on its own.
  const autoChecked = useRef(false);
  useEffect(() => {
    if (autoChecked.current || !snapshot || !onSnapshotChange) return;
    autoChecked.current = true;
    if (isCheckDue(snapshot, new Date())) void checkNew.current(true);
  }, [snapshot, onSnapshotChange, checkNew]);

  const stats = useMemo(() => {
    const works = result?.works ?? [];
    const high = works.filter((w) => w.overlap === "high" && !w.same_title);
    return {
      high: high.length,
      moderate: works.filter((w) => w.overlap === "moderate").length,
      uncitedClose: high.filter((w) => !w.in_bib_key).length,
    };
  }, [result]);
  const canScore = Boolean(result && (result.manuscript.title || result.manuscript.has_abstract));
  const works = (result?.works ?? []).filter((w) => !onlyUncited || !w.in_bib_key);

  return (
    <section aria-labelledby="research-related-title">
      <h3 id="research-related-title" className="text-sm font-semibold text-foreground">
        {t.title}
      </h3>
      <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">{t.description}</p>

      <form
        className="mt-3 space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          search();
        }}
      >
        <label htmlFor="research-query" className="block text-[11px] font-medium text-foreground">
          {t.queryLabel}
        </label>
        <div className="flex gap-2">
          <input
            id="research-query"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.queryPlaceholder}
            aria-describedby="research-query-hint"
            autoComplete="off"
            className="min-w-0 flex-1 rounded-md border border-border/60 bg-background px-2 py-1.5 text-xs"
          />
          <RunButton loading={loading} />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p id="research-query-hint" className="text-[10px] text-muted-foreground">
            {t.queryHint}
          </p>
          <YearFilter id="research-related-year" value={fromYear} onChange={setFromYear} />
        </div>
      </form>

      {error ? (
        <p className="mt-2 text-[11px] text-destructive" role="alert">
          {error}
        </p>
      ) : null}

      {result ? (
        <div className="mt-3 space-y-3" aria-live="polite">
          <p className="text-[10px] text-muted-foreground">
            {t.usedQuery(result.query, compactCount(result.total, locale))}
          </p>
          {snapshot && onSnapshotChange ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border/60 px-2 py-1.5">
              <span className="text-[10px] text-muted-foreground">
                {t.savedOn(snapshot.savedAt.slice(0, 10))}
              </span>
              <button
                type="button"
                onClick={() => void checkNew.current(false)}
                disabled={watch.loading}
                className="inline-flex items-center gap-1 rounded border border-border px-2 py-0.5 text-[10px] font-medium text-muted-foreground transition hover:bg-secondary disabled:opacity-50"
              >
                {watch.loading ? (
                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
                ) : (
                  <BellRing className="h-3 w-3" aria-hidden />
                )}
                {watch.loading ? t.checkingNew : t.checkNew}
              </button>
              {watch.message ? (
                <p
                  className={`w-full text-[11px] ${watch.error ? "text-destructive" : "text-foreground"}`}
                  role={watch.error ? "alert" : undefined}
                >
                  {watch.message}
                  {watch.auto && !watch.error ? (
                    <span className="text-muted-foreground"> {t.autoCheckNote}</span>
                  ) : null}
                </p>
              ) : null}
            </div>
          ) : null}
          {result.works.length === 0 ? (
            <p className="text-[11px] text-muted-foreground">{t.empty}</p>
          ) : (
            <>
              {canScore ? (
                <p className="rounded-md bg-muted/40 px-2 py-1.5 text-[11px] text-foreground">
                  {stats.high
                    ? t.summary(stats.high, stats.moderate, stats.uncitedClose)
                    : t.noHigh}
                </p>
              ) : null}
              <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <input
                  type="checkbox"
                  checked={onlyUncited}
                  onChange={(e) => setOnlyUncited(e.target.checked)}
                />
                {t.filterUncited}
              </label>
              <ul className="space-y-2">
                {works.map((work) => (
                  <ResearchWorkCard
                    key={work.id}
                    work={work}
                    inBibKey={work.in_bib_key}
                    addState={adder.states[work.id]}
                    canAdd={adder.canAdd}
                    onAdd={() => void adder.add(work)}
                    badge={
                      canScore ? (
                        <span
                          className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium ${OVERLAP_STYLE[work.overlap]}`}
                          title={t.overlapHelp}
                        >
                          {t.overlap[work.overlap]} · {Math.round(work.similarity * 100)}%
                        </span>
                      ) : null
                    }
                  >
                    {newIds.has(work.id) ? (
                      <span className="mt-1 inline-block rounded-full bg-primary px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-primary-foreground">
                        {t.newBadge}
                      </span>
                    ) : null}
                    {work.same_title ? (
                      <p className="mt-1 text-[10px] font-medium text-amber-700 dark:text-amber-300">
                        {t.sameTitle}
                      </p>
                    ) : null}
                    {canScore && work.shared_terms.length ? (
                      <p className="mt-1 text-[10px] text-muted-foreground">
                        {t.shared}:{" "}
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
                    {canScore && !work.has_abstract ? (
                      <p className="mt-1 text-[10px] italic text-muted-foreground">
                        {t.noAbstract}
                      </p>
                    ) : null}
                  </ResearchWorkCard>
                ))}
              </ul>
              {result.venues.length ? (
                <div>
                  <h4 className="text-xs font-semibold text-foreground">{t.venuesTitle}</h4>
                  <p className="text-[10px] text-muted-foreground">{t.venuesHelp}</p>
                  <ul className="mt-1 space-y-0.5 text-[11px]">
                    {result.venues.map((venue) => (
                      <li key={venue.name} className="flex justify-between gap-2">
                        <span className="text-foreground">
                          {venue.name}
                          {venue.is_oa ? (
                            <span className="ml-1 text-[10px] text-emerald-700 dark:text-emerald-400">
                              {t.oa}
                            </span>
                          ) : null}
                          {venue.in_doaj ? (
                            <span className="ml-1 text-[10px] text-muted-foreground">{t.doaj}</span>
                          ) : null}
                        </span>
                        <span className="tabular-nums text-muted-foreground">{venue.count}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {result.years.length > 1 ? (
                <div>
                  <h4 className="mb-1 text-xs font-semibold text-foreground">{t.yearsTitle}</h4>
                  <YearBars series={result.years} label={t.yearsTitle} />
                  <div className="mt-0.5 flex justify-between text-[10px] text-muted-foreground">
                    <span>{result.years[0].year}</span>
                    <span>{result.years[result.years.length - 1].year}</span>
                  </div>
                </div>
              ) : null}
            </>
          )}
        </div>
      ) : null}
    </section>
  );
}
