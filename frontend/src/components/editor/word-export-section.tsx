import { FileText, Loader2 } from "lucide-react";
import { useState } from "react";

import { useLocale } from "@/components/locale-context";
import { downloadWordExport, type WordExportStyle } from "@/lib/api/export-api";
import { wordExportCopy } from "@/lib/word-export-i18n";

type Props = { paperId: string };

const STYLES: WordExportStyle[] = ["ieee", "apa", "vancouver"];

/** Download the paper as a Word review copy, and show what could not be carried over. */
export function WordExportSection({ paperId }: Props) {
  const { locale } = useLocale();
  const t = wordExportCopy(locale);
  const [style, setStyle] = useState<WordExportStyle>("ieee");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);

  const download = async () => {
    setBusy(true);
    setError(null);
    setWarnings([]);
    try {
      const result = await downloadWordExport(paperId, style, locale);
      const url = URL.createObjectURL(result.blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = result.filename;
      anchor.click();
      URL.revokeObjectURL(url);
      setWarnings(result.warnings);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="word-export-title">
      <h2 id="word-export-title" className="tools-section-title mt-6">
        {t.title}
      </h2>
      <p className="text-[11px] leading-relaxed text-muted-foreground">{t.description}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
          {t.style}
          <select
            className="rounded border border-border/60 bg-background px-1.5 py-1 text-xs text-foreground"
            value={style}
            onChange={(e) => setStyle(e.target.value as WordExportStyle)}
          >
            {STYLES.map((s) => (
              <option key={s} value={s}>
                {t.styles[s]}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={() => void download()}
          disabled={busy}
          className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-foreground transition hover:bg-secondary disabled:opacity-50"
        >
          {busy ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
          ) : (
            <FileText className="h-3.5 w-3.5" aria-hidden />
          )}
          {busy ? t.downloading : t.download}
        </button>
      </div>
      {warnings.length ? (
        <div className="mt-2 text-[11px] text-amber-700 dark:text-amber-400" role="status">
          <p>{t.warnings}</p>
          <ul className="ml-4 list-disc">
            {warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {error ? (
        <p className="mt-2 text-[11px] text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}
