import { CheckCircle2, ExternalLink, Target } from "lucide-react";
import { useState } from "react";

import { useLocale } from "@/components/locale-context";
import {
  findJournals,
  toTargetVenue,
  type JournalFinderResponse,
  type TargetVenue,
  type VenueSuggestion,
} from "@/lib/api/research-api";
import type { ProjectFile } from "@/lib/project-store";
import { bibSource, compactCount, manuscriptSource } from "@/lib/research";
import { researchCopy } from "@/lib/research-i18n";
import { RunButton, YearFilter } from "./research-controls";
import { useResearchRequest } from "./use-research";

const CHIP = "rounded bg-muted px-1.5 py-0.5 text-[10px] text-foreground/80";

/** Where to submit: venues from every publisher that publish work like the manuscript. */
export function ResearchJournalsSection({
  projectId,
  projectFiles,
  mainFile,
  targetVenue,
  onTargetVenueChange,
}: {
  projectId: string;
  projectFiles: ProjectFile[];
  mainFile: string;
  targetVenue: TargetVenue | null;
  onTargetVenueChange?: (venue: TargetVenue | null) => void;
}) {
  const { locale } = useLocale();
  const t = researchCopy(locale).journals;
  const [fromYear, setFromYear] = useState<number | null>(null);
  const { result, loading, error, run } = useResearchRequest<JournalFinderResponse>(
    `${projectId}:journals`,
    locale,
  );

  return (
    <section aria-labelledby="research-journals-title">
      <h3 id="research-journals-title" className="text-sm font-semibold text-foreground">
        {t.title}
      </h3>
      <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">{t.description}</p>
      <form
        className="mt-3 flex flex-wrap items-center justify-between gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void run((signal) =>
            findJournals({
              latexContent: manuscriptSource(projectFiles, mainFile),
              bibContent: bibSource(projectFiles),
              fromYear,
              locale,
              signal,
            }),
          );
        }}
      >
        <YearFilter id="research-journals-year" value={fromYear} onChange={setFromYear} />
        <RunButton loading={loading} />
      </form>

      {error ? (
        <p className="mt-2 text-[11px] text-destructive" role="alert">
          {error}
        </p>
      ) : null}

      {result ? (
        <div className="mt-3 space-y-2" aria-live="polite">
          <p className="text-[10px] text-muted-foreground">
            {t.searched(result.query, result.pool, result.from_year)}
          </p>
          {result.venues.length ? (
            <ul className="space-y-2">
              {result.venues.map((venue) => (
                <VenueCard
                  key={venue.id}
                  venue={venue}
                  isTarget={targetVenue?.id === venue.id}
                  onSetTarget={
                    onTargetVenueChange
                      ? () => onTargetVenueChange(toTargetVenue(venue))
                      : undefined
                  }
                />
              ))}
            </ul>
          ) : (
            <p className="text-[11px] text-muted-foreground">{t.empty}</p>
          )}
          <p className="text-[10px] leading-relaxed text-muted-foreground">{t.caveat}</p>
        </div>
      ) : null}
    </section>
  );
}

function VenueCard({
  venue,
  isTarget,
  onSetTarget,
}: {
  venue: VenueSuggestion;
  isTarget: boolean;
  onSetTarget?: () => void;
}) {
  const { locale } = useLocale();
  const t = researchCopy(locale).journals;
  const usd = (n: number) =>
    new Intl.NumberFormat(locale, {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: 0,
    }).format(n);
  return (
    <li
      className={`rounded-lg border px-3 py-2 text-xs ${isTarget ? "border-primary/60 bg-primary/5" : "border-border/50 bg-card"}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-medium leading-snug text-foreground">{venue.name}</p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {[t.types[venue.type] ?? venue.type, venue.publisher, venue.issn]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <div className="w-16 shrink-0 text-right" title={t.fitHelp}>
          <p className="text-[10px] text-muted-foreground">{t.fit}</p>
          <div className="mt-1 h-1.5 w-full rounded-full bg-muted" aria-hidden>
            <div
              className="h-1.5 rounded-full bg-primary/70"
              style={{ width: `${Math.round(venue.fit * 100)}%` }}
            />
          </div>
          <span className="sr-only">{Math.round(venue.fit * 100)}%</span>
        </div>
      </div>
      <div className="mt-1.5 flex flex-wrap gap-1">
        <span className={CHIP}>{t.similar(venue.matched)}</span>
        {venue.cited_in_bib ? (
          <span className={`${CHIP} bg-emerald-500/10 text-emerald-800 dark:text-emerald-300`}>
            {t.youCite(venue.cited_in_bib)}
          </span>
        ) : null}
        <span className={CHIP}>{venue.apc_usd != null ? t.apc(usd(venue.apc_usd)) : t.noApc}</span>
        {venue.is_oa ? <span className={CHIP}>{t.oa}</span> : null}
        {venue.in_doaj ? <span className={CHIP}>{t.doaj}</span> : null}
        {venue.h_index != null ? <span className={CHIP}>{t.hIndex(venue.h_index)}</span> : null}
        {venue.mean_citedness_2yr != null ? (
          <span className={CHIP} title={t.citednessHelp}>
            {t.citedness(compactCount(venue.mean_citedness_2yr, locale))}
          </span>
        ) : null}
      </div>
      {venue.examples.length ? (
        <details className="mt-1.5">
          <summary className="cursor-pointer text-[10px] text-muted-foreground">
            {t.examples}
          </summary>
          <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px]">
            {venue.examples.map((ex) => (
              <li key={ex.id}>
                <a
                  href={ex.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-foreground hover:underline"
                >
                  {ex.title}
                </a>
                {ex.year ? <span className="text-muted-foreground"> ({ex.year})</span> : null}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {isTarget ? (
          <span className="inline-flex items-center gap-1 text-[10px] font-medium text-primary">
            <CheckCircle2 className="h-3 w-3" aria-hidden />
            {t.isTarget}
          </span>
        ) : onSetTarget ? (
          <button
            type="button"
            onClick={onSetTarget}
            className="inline-flex items-center gap-1 rounded border border-border px-2 py-0.5 text-[10px] font-medium text-muted-foreground transition hover:bg-secondary"
          >
            <Target className="h-3 w-3" aria-hidden />
            {t.setTarget}
          </button>
        ) : null}
        {venue.homepage ? (
          <a
            href={venue.homepage}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded border border-border px-2 py-0.5 text-[10px] font-medium text-muted-foreground transition hover:bg-secondary"
          >
            <ExternalLink className="h-3 w-3" aria-hidden />
            {t.homepage}
          </a>
        ) : null}
      </div>
    </li>
  );
}
