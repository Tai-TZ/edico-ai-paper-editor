import { Plus, TrendingDown, TrendingUp, X } from "lucide-react";
import { useState } from "react";

import { useLocale } from "@/components/locale-context";
import {
  exploreTopicLandscape,
  type PairLevel,
  type ResearchLandscapeResponse,
} from "@/lib/api/research-api";
import { compactCount, formatShare, formatTrend } from "@/lib/research";
import { researchCopy } from "@/lib/research-i18n";
import { RunButton, YearBars, YearFilter } from "./research-controls";
import { useResearchRequest } from "./use-research";

const MAX_TERMS = 4;

const LEVEL_STYLE: Record<PairLevel, string> = {
  rare: "border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300",
  emerging: "border-sky-500/30 bg-sky-500/10 text-sky-800 dark:text-sky-300",
  common: "border-border bg-muted text-muted-foreground",
};

type LandscapeSectionProps = {
  projectId: string;
  /** Phrases from the manuscript (author keywords, then title phrases), offered as chips. */
  suggestions: string[];
};

/** Topic gaps: volume and trend of each topic, and how often pairs of them are studied together. */
export function ResearchLandscapeSection({ projectId, suggestions }: LandscapeSectionProps) {
  const { locale } = useLocale();
  const t = researchCopy(locale).landscape;
  const { result, loading, error, run } = useResearchRequest<ResearchLandscapeResponse>(
    `${projectId}:landscape`,
    locale,
  );
  // Coming back to the tab restores the topics of the last run along with its result.
  const [terms, setTerms] = useState<string[]>(() => result?.terms.map((x) => x.term) ?? []);
  const [draft, setDraft] = useState("");
  const [fromYear, setFromYear] = useState<number | null>(null);

  const addTerm = (value: string) => {
    const term = value.trim().replace(/\s+/g, " ");
    if (!term || terms.length >= MAX_TERMS) return;
    if (terms.some((x) => x.toLowerCase() === term.toLowerCase())) return;
    setTerms([...terms, term]);
  };
  const offered = suggestions
    .filter((s) => !terms.some((x) => x.toLowerCase() === s.toLowerCase()))
    .slice(0, 6);
  const requests = terms.length + (terms.length * (terms.length - 1)) / 2;

  return (
    <section aria-labelledby="research-landscape-title">
      <h3 id="research-landscape-title" className="text-sm font-semibold text-foreground">
        {t.title}
      </h3>
      <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">{t.description}</p>

      <p className="mt-3 text-[11px] font-medium text-foreground">{t.termsLabel}</p>
      <ul className="mt-1 flex flex-wrap gap-1.5">
        {terms.map((term) => (
          <li
            key={term}
            className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2 py-0.5 text-[11px]"
          >
            {term}
            <button
              type="button"
              onClick={() => setTerms(terms.filter((x) => x !== term))}
              aria-label={t.removeTerm(term)}
              className="rounded-full text-muted-foreground hover:text-foreground"
            >
              <X className="h-3 w-3" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      {terms.length < MAX_TERMS ? (
        <form
          className="mt-2 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            addTerm(draft);
            setDraft("");
          }}
        >
          <label htmlFor="research-term" className="sr-only">
            {t.termPlaceholder}
          </label>
          <input
            id="research-term"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={t.termPlaceholder}
            maxLength={120}
            autoComplete="off"
            className="min-w-0 flex-1 rounded-md border border-border/60 bg-background px-2 py-1.5 text-xs"
          />
          <button
            type="submit"
            disabled={!draft.trim()}
            className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-[11px] font-medium text-muted-foreground transition hover:bg-secondary disabled:opacity-50"
          >
            <Plus className="h-3 w-3" aria-hidden />
            {t.addTerm}
          </button>
        </form>
      ) : null}
      {offered.length && terms.length < MAX_TERMS ? (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground">
          <span>{t.suggested}</span>
          {offered.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => addTerm(s)}
              className="rounded-full border border-dashed border-border px-2 py-0.5 hover:bg-secondary hover:text-foreground"
            >
              + {s}
            </button>
          ))}
        </div>
      ) : null}

      <form
        className="mt-3 flex flex-wrap items-center justify-between gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (terms.length < 2) return;
          void run((signal) => exploreTopicLandscape({ terms, fromYear, locale, signal }));
        }}
      >
        <YearFilter id="research-landscape-year" value={fromYear} onChange={setFromYear} />
        <div className="flex items-center gap-2">
          <span className="text-[10px] text-muted-foreground">
            {terms.length >= 2 ? t.cost(requests) : t.needTwo}
          </span>
          <RunButton loading={loading} disabled={terms.length < 2} />
        </div>
      </form>

      {error ? (
        <p className="mt-2 text-[11px] text-destructive" role="alert">
          {error}
        </p>
      ) : null}

      {result && result.terms.length ? (
        <div className="mt-3 space-y-3" aria-live="polite">
          <ul className="space-y-2">
            {result.terms.map((term) => {
              const trend = formatTrend(term.trend);
              return (
                <li
                  key={term.term}
                  className="rounded-lg border border-border/50 bg-card px-3 py-2 text-xs"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-medium text-foreground">{term.term}</span>
                    <span className="text-[11px] tabular-nums text-muted-foreground">
                      {t.works(compactCount(term.total, locale))}
                    </span>
                  </div>
                  <div className="mt-1.5">
                    <YearBars series={term.series} label={`${term.term}: ${t.trendHelp}`} />
                  </div>
                  <div className="mt-0.5 flex justify-between text-[10px] text-muted-foreground">
                    <span>{term.series[0]?.year}</span>
                    {trend ? (
                      <span className="inline-flex items-center gap-0.5" title={t.trendHelp}>
                        {(term.trend ?? 0) >= 0 ? (
                          <TrendingUp className="h-3 w-3" aria-hidden />
                        ) : (
                          <TrendingDown className="h-3 w-3" aria-hidden />
                        )}
                        {t.trend(trend)}
                      </span>
                    ) : null}
                    <span>{term.series[term.series.length - 1]?.year}</span>
                  </div>
                </li>
              );
            })}
          </ul>

          <div>
            <h4 className="text-xs font-semibold text-foreground">{t.pairsTitle}</h4>
            <ul className="mt-1 space-y-2">
              {result.pairs.map((pair) => (
                <li
                  key={`${pair.a}|${pair.b}`}
                  className="rounded-lg border border-border/50 bg-card px-3 py-2 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-medium text-foreground">
                      {pair.a} + {pair.b}
                    </span>
                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium ${LEVEL_STYLE[pair.level]}`}
                    >
                      {t.level[pair.level]}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    {t.pairCount(compactCount(pair.count, locale), formatShare(pair.share))}
                  </p>
                  {pair.level === "rare" ? (
                    <p className="mt-1 text-[11px] text-foreground/85">{t.rareHint}</p>
                  ) : null}
                  {pair.level !== "common" && pair.examples.length ? (
                    <div className="mt-1.5">
                      <p className="text-[10px] font-medium text-muted-foreground">{t.examples}</p>
                      <ul className="mt-0.5 list-disc space-y-0.5 pl-4 text-[11px]">
                        {pair.examples.map((ex) => (
                          <li key={ex.id}>
                            <a
                              href={ex.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-foreground hover:underline"
                            >
                              {ex.title}
                            </a>
                            {ex.year ? (
                              <span className="text-muted-foreground"> ({ex.year})</span>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
          <p className="text-[10px] leading-relaxed text-muted-foreground">{t.disclaimer}</p>
        </div>
      ) : null}
    </section>
  );
}
