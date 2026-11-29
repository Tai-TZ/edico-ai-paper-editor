import { ExternalLink, Target } from "lucide-react";

import { useLocale } from "@/components/locale-context";
import type { TargetVenue } from "@/lib/api/research-api";
import { researchCopy } from "@/lib/research-i18n";

/** Preflight header: the chosen journal / conference, its guidelines, and what to fill in from them. */
export function TargetVenueBanner({
  venue,
  onChoose,
  onClear,
}: {
  venue: TargetVenue | null;
  onChoose: () => void;
  onClear?: () => void;
}) {
  const { locale } = useLocale();
  const t = researchCopy(locale).journals;
  const link =
    "inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline";
  return (
    <div className="mb-4 rounded-lg border border-border/60 bg-card px-3 py-2 text-xs">
      <p className="flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
        <Target className="h-3 w-3" aria-hidden />
        {t.bannerLabel}
      </p>
      {venue ? (
        <>
          <p className="mt-1 font-medium text-foreground">
            {venue.name}
            {venue.publisher ? (
              <span className="font-normal text-muted-foreground"> · {venue.publisher}</span>
            ) : null}
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground">{t.bannerHint}</p>
          <div className="mt-1.5 flex flex-wrap gap-3">
            {venue.homepage ? (
              <a href={venue.homepage} target="_blank" rel="noopener noreferrer" className={link}>
                <ExternalLink className="h-3 w-3" aria-hidden />
                {t.bannerGuidelines}
              </a>
            ) : null}
            <button type="button" className={link} onClick={onChoose}>
              {t.bannerChange}
            </button>
            {onClear ? (
              <button type="button" className={link} onClick={onClear}>
                {t.bannerClear}
              </button>
            ) : null}
          </div>
        </>
      ) : (
        <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] text-muted-foreground">{t.bannerNone}</p>
          <button type="button" className={link} onClick={onChoose}>
            {t.bannerChoose}
          </button>
        </div>
      )}
    </div>
  );
}
