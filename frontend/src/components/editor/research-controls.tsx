import { Loader2, Search } from "lucide-react";

import { useLocale } from "@/components/locale-context";
import { researchCopy } from "@/lib/research-i18n";

const SPANS = [3, 5, 10] as const;

/** "From year" select: any year, or the last 3 / 5 / 10 years. */
export function YearFilter({
  id,
  value,
  onChange,
}: {
  id: string;
  value: number | null;
  onChange: (year: number | null) => void;
}) {
  const { locale } = useLocale();
  const t = researchCopy(locale);
  const thisYear = new Date().getFullYear();
  return (
    <label htmlFor={id} className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
      {t.fromYear}
      <select
        id={id}
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}
        className="rounded-md border border-border/60 bg-background px-1.5 py-1 text-[11px] text-foreground"
      >
        <option value="">{t.anyYear}</option>
        {SPANS.map((span) => (
          <option key={span} value={thisYear - span + 1}>
            {t.lastYears(span)}
          </option>
        ))}
      </select>
    </label>
  );
}

export function RunButton({ loading, disabled }: { loading: boolean; disabled?: boolean }) {
  const { locale } = useLocale();
  const t = researchCopy(locale);
  return (
    <button
      type="submit"
      disabled={loading || disabled}
      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
    >
      {loading ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
      ) : (
        <Search className="h-3.5 w-3.5" aria-hidden />
      )}
      {loading ? t.running : t.run}
    </button>
  );
}

/** Small bar chart of counts per year (no axis; the title attribute gives the exact numbers). */
export function YearBars({
  series,
  label,
}: {
  series: { year: number; count: number }[];
  label: string;
}) {
  if (!series.length) return null;
  // Missing years are drawn as empty bars so the time axis stays even.
  const byYear = new Map(series.map((s) => [s.year, s.count]));
  const first = Math.min(...byYear.keys());
  const last = Math.max(...byYear.keys());
  const filled = Array.from({ length: last - first + 1 }, (_, i) => ({
    year: first + i,
    count: byYear.get(first + i) ?? 0,
  }));
  const max = Math.max(1, ...filled.map((s) => s.count));
  return (
    <div role="img" aria-label={label} className="flex h-8 items-end gap-px">
      {filled.map((s) => (
        <div
          key={s.year}
          title={`${s.year}: ${s.count}`}
          className="min-w-[3px] flex-1 rounded-t-sm bg-primary/60"
          style={{ height: `${Math.max(4, (s.count / max) * 100)}%` }}
        />
      ))}
    </div>
  );
}
