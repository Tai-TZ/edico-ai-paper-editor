import { ClipboardCheck, Loader2 } from "lucide-react";

import { useLocale } from "@/components/locale-context";
import type { PreflightReport, PreflightSeverity } from "@/lib/api/preflight-api";
import { preflightCopy } from "@/lib/preflight-i18n";
import { cn } from "@/lib/utils";

const ACTION_BTN =
  "inline-flex items-center justify-center gap-1.5 border border-foreground/30 px-3 py-2 font-sans-ui text-[10px] uppercase tracking-[0.14em] text-foreground transition hover:border-foreground hover:bg-foreground hover:text-background disabled:cursor-not-allowed disabled:opacity-50";

const SEVERITIES: PreflightSeverity[] = ["critical", "warning", "info"];

const SEVERITY_TEXT: Record<PreflightSeverity, string> = {
  critical: "text-destructive",
  warning: "text-amber-800 dark:text-amber-300",
  info: "text-sky-800 dark:text-sky-300",
};

type PreflightExportSectionProps = {
  report: PreflightReport | null;
  loading: boolean;
  error: string | null;
  onRun: () => void;
  onOpen: () => void;
};

/** Submission Preflight summary in the Export dialog: last run's counts, run again, open details. */
export function PreflightExportSection({
  report,
  loading,
  error,
  onRun,
  onOpen,
}: PreflightExportSectionProps) {
  const { locale } = useLocale();
  const t = preflightCopy(locale);
  const copy = t.exportSection;

  const status = !report
    ? copy.notRun
    : report.no_content
      ? copy.noContent
      : report.findings.length === 0
        ? copy.clean
        : null;

  return (
    <section
      aria-labelledby="preflight-export-title"
      className="mt-5 rounded border border-border/70 bg-card"
    >
      <div className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="font-sans-ui text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
            {copy.eyebrow}
          </p>
          <h3
            id="preflight-export-title"
            className="mt-1 font-serif-display text-lg font-bold tracking-tight text-foreground"
          >
            {copy.title}
          </h3>
          <p className="mt-1 max-w-xl text-xs leading-relaxed text-muted-foreground">
            {copy.description}
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <button type="button" className={ACTION_BTN} onClick={onRun} disabled={loading}>
            {loading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
            ) : (
              <ClipboardCheck className="h-3.5 w-3.5" aria-hidden />
            )}
            {loading ? t.running : report ? copy.rerun : copy.run}
          </button>
          {report ? (
            <button type="button" className={ACTION_BTN} onClick={onOpen}>
              {copy.open}
            </button>
          ) : null}
        </div>
      </div>
      <div className="border-t border-border/70 px-4 py-3" aria-live="polite">
        {error ? (
          <p className="text-xs text-destructive" role="alert">
            {error}
          </p>
        ) : status ? (
          <p className="text-xs text-muted-foreground">{status}</p>
        ) : (
          <dl className="flex flex-wrap gap-x-6 gap-y-2">
            {SEVERITIES.map((severity) => (
              <div key={severity} className="flex items-baseline gap-2">
                <dt className="font-sans-ui text-[9px] uppercase tracking-[0.16em] text-muted-foreground">
                  {t.severity[severity]}
                </dt>
                <dd
                  className={cn(
                    "font-mono text-lg tabular-nums leading-none",
                    (report?.counts[severity] ?? 0) > 0
                      ? SEVERITY_TEXT[severity]
                      : "text-muted-foreground",
                  )}
                >
                  {report?.counts[severity] ?? 0}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </section>
  );
}
