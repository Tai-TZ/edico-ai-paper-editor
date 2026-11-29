import { AlertTriangle, CheckCircle2, Loader2, ShieldCheck } from "lucide-react";

import { useLocale } from "@/components/locale-context";
import type { ReferenceGateItem } from "@/lib/api/research-api";
import { researchCopy } from "@/lib/research-i18n";
import { cn } from "@/lib/utils";
import type { ReferenceGate } from "./use-reference-gate";

const ACTION_BTN =
  "inline-flex items-center justify-center gap-1.5 border border-foreground/30 px-3 py-2 font-sans-ui text-[10px] uppercase tracking-[0.14em] text-foreground transition hover:border-foreground hover:bg-foreground hover:text-background disabled:cursor-not-allowed disabled:opacity-50";

const SEVERITY_STYLE: Record<ReferenceGateItem["severity"], string> = {
  blocker: "border-destructive/40 bg-destructive/5",
  warning: "border-amber-500/40 bg-amber-500/5",
  ok: "border-border/60",
};

const LABEL_STYLE: Record<ReferenceGateItem["severity"], string> = {
  blocker: "text-destructive",
  warning: "text-amber-800 dark:text-amber-300",
  ok: "text-emerald-700 dark:text-emerald-400",
};

/** Export dialog: is every cited reference real and not retracted? Blockers gate the download. */
export function ReferenceGateSection({
  gate,
  onOpenCitations,
}: {
  gate: ReferenceGate;
  onOpenCitations?: () => void;
}) {
  const { locale } = useLocale();
  const t = researchCopy(locale).gate;
  const { report, loading, error, hasCitations, run } = gate;
  const flagged = report?.items.filter((item) => item.severity !== "ok") ?? [];

  return (
    <section
      aria-labelledby="reference-gate-title"
      className="mt-5 rounded border border-border/70 bg-card"
    >
      <div className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="font-sans-ui text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
            {t.eyebrow}
          </p>
          <h3
            id="reference-gate-title"
            className="mt-1 font-serif-display text-lg font-bold tracking-tight text-foreground"
          >
            {t.title}
          </h3>
          <p className="mt-1 max-w-xl text-xs leading-relaxed text-muted-foreground">
            {t.description}
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <button
            type="button"
            className={ACTION_BTN}
            onClick={run}
            disabled={loading || !hasCitations}
          >
            {loading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
            ) : (
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
            )}
            {loading ? t.running : report ? t.rerun : t.run}
          </button>
          {flagged.length && onOpenCitations ? (
            <button type="button" className={ACTION_BTN} onClick={onOpenCitations}>
              {t.openCitations}
            </button>
          ) : null}
        </div>
      </div>
      <div className="border-t border-border/70 px-4 py-3 text-xs" aria-live="polite">
        {!hasCitations ? (
          <p className="text-muted-foreground">{t.noCitations}</p>
        ) : error ? (
          <p className="text-destructive" role="alert">
            {error}
          </p>
        ) : loading && !report ? (
          <p className="text-muted-foreground">{t.checking}</p>
        ) : report ? (
          <div className="space-y-2">
            {flagged.length === 0 ? (
              <p className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="h-4 w-4" aria-hidden />
                {t.allClear(report.cited)}
              </p>
            ) : (
              <>
                <p className="text-foreground">
                  {t.summary(report.ok, report.blockers, report.warnings)}
                </p>
                <ul className="space-y-1.5">
                  {flagged.map((item) => (
                    <GateItem key={item.key} item={item} />
                  ))}
                </ul>
              </>
            )}
            {!report.retraction_checked ? (
              <p className="flex items-center gap-1.5 text-amber-800 dark:text-amber-300">
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden />
                {t.retractionUnknown}
              </p>
            ) : null}
            {report.truncated ? <p className="text-muted-foreground">{t.truncated}</p> : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}

function GateItem({ item }: { item: ReferenceGateItem }) {
  const { locale } = useLocale();
  const t = researchCopy(locale).gate;
  const showFound =
    item.found_title &&
    (item.status === "id_mismatch" ||
      item.status === "not_found" ||
      item.status === "title_differs");
  return (
    <li className={cn("rounded border px-3 py-2", SEVERITY_STYLE[item.severity])}>
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span
          className={cn(
            "font-sans-ui text-[10px] font-semibold uppercase tracking-[0.12em]",
            LABEL_STYLE[item.severity],
          )}
        >
          {t.status[item.status]}
        </span>
        <code className="rounded bg-muted px-1 py-0.5 font-mono text-[10px]">{item.key}</code>
        {item.title ? <span className="text-foreground">{item.title}</span> : null}
      </div>
      <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
        {t.explain[item.status]}
      </p>
      {showFound ? (
        <p className="mt-0.5 text-[11px] italic text-muted-foreground">
          {item.status === "not_found"
            ? t.closestMatch(item.found_title)
            : t.actualPaper(item.found_title)}
        </p>
      ) : null}
    </li>
  );
}
