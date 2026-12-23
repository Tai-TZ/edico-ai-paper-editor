import { BookCheck, ExternalLink, FileText, Loader2, Plus } from "lucide-react";
import type { ReactNode } from "react";

import { useLocale } from "@/components/locale-context";
import type { ResearchWork } from "@/lib/api/research-api";
import { authorsLine, compactCount, workIdentifier } from "@/lib/research";
import { researchCopy } from "@/lib/research-i18n";
import type { AddState } from "./use-research";

const SECONDARY_BTN =
  "inline-flex items-center gap-1 rounded border border-border px-2 py-0.5 text-[10px] font-medium text-muted-foreground transition hover:bg-secondary disabled:opacity-50";

type ResearchWorkCardProps = {
  work: Pick<
    ResearchWork,
    | "title"
    | "url"
    | "authors"
    | "author_count"
    | "venue"
    | "year"
    | "cited_by_count"
    | "is_retracted"
    | "oa_url"
    | "doi"
    | "arxiv_id"
  >;
  /** Cite key when the work is already in the project's .bib. */
  inBibKey?: string;
  badge?: ReactNode;
  children?: ReactNode;
  addState?: AddState;
  canAdd: boolean;
  onAdd: () => void;
  /** Replaces the default "In your .bib" / "Add to .bib" control (e.g. a Cite button). */
  primaryAction?: ReactNode;
};

/** One OpenAlex work: title link, authors · venue · year · citations, and an Add to .bib action. */
export function ResearchWorkCard({
  work,
  inBibKey = "",
  badge,
  children,
  addState,
  canAdd,
  onAdd,
  primaryAction,
}: ResearchWorkCardProps) {
  const { locale } = useLocale();
  const t = researchCopy(locale).work;
  const meta = [authorsLine(work), work.venue, work.year ? String(work.year) : ""]
    .filter(Boolean)
    .join(" · ");
  const hasIdentifier = Boolean(workIdentifier(work));

  return (
    <li className="rounded-lg border border-border/50 bg-card px-3 py-2 text-xs">
      <div className="flex items-start justify-between gap-2">
        <a
          href={work.url}
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium leading-snug text-foreground hover:underline"
        >
          {work.title}
        </a>
        {badge}
      </div>
      {meta ? <p className="mt-1 text-[11px] text-muted-foreground">{meta}</p> : null}
      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-muted-foreground">
        <span>{t.cited(compactCount(work.cited_by_count, locale))}</span>
        {work.is_retracted ? (
          <span className="font-semibold text-destructive">{t.retracted}</span>
        ) : null}
        {work.oa_url ? (
          <a
            href={work.oa_url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-0.5 hover:text-foreground hover:underline"
          >
            <FileText className="h-3 w-3" aria-hidden />
            {t.openAccess}
          </a>
        ) : null}
      </div>
      {children}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {primaryAction ? (
          primaryAction
        ) : inBibKey ? (
          <span className="inline-flex items-center gap-1 text-[10px] text-emerald-700 dark:text-emerald-400">
            <BookCheck className="h-3 w-3" aria-hidden />
            {t.inBib(inBibKey)}
          </span>
        ) : (
          <button
            type="button"
            className={SECONDARY_BTN}
            onClick={onAdd}
            disabled={!canAdd || !hasIdentifier || addState?.status === "loading"}
            title={!hasIdentifier ? t.noIdentifier : undefined}
          >
            {addState?.status === "loading" ? (
              <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
            ) : (
              <Plus className="h-3 w-3" aria-hidden />
            )}
            {addState?.status === "loading" ? t.adding : t.addToBib}
          </button>
        )}
        <a
          href={work.url}
          target="_blank"
          rel="noopener noreferrer"
          className={SECONDARY_BTN}
          aria-label={`${t.open}: ${work.title}`}
        >
          <ExternalLink className="h-3 w-3" aria-hidden />
          {t.open}
        </a>
      </div>
      {addState?.message ? (
        <p
          className={`mt-1 text-[10px] ${addState.status === "error" ? "text-destructive" : "text-muted-foreground"}`}
          role={addState.status === "error" ? "alert" : undefined}
        >
          {addState.message}
        </p>
      ) : null}
    </li>
  );
}
