import { AlertTriangle, Check, Copy, Loader2, Plus, Search } from "lucide-react";
import { useMemo, useRef, useState } from "react";

import { useLocale } from "@/components/locale-context";
import { toUserFacingMessage } from "@/lib/api/api-errors";
import { lookupReference, type CitationLookupResponse } from "@/lib/api/citation-format-api";
import { isBibFile, type ProjectFile } from "@/lib/project-store";
import { referencesCopy } from "@/lib/references-i18n";

type CopyTarget = "bibtex" | "cite";

type AddReferencePanelProps = {
  projectFiles: ProjectFile[];
  /** Propose appending `entry` to the .bib at `path` behind Accept/Reject; false when it cannot. */
  onAddBibEntry?: (path: string, entry: string, key: string) => boolean;
};

const SECONDARY_BTN =
  "inline-flex items-center gap-1 rounded border border-border px-2 py-1 text-[10px] font-medium text-muted-foreground transition hover:bg-secondary disabled:opacity-50";

/** DOI / arXiv ID → BibTeX entry from the registry record, added to the project's .bib via a diff. */
export function AddReferencePanel({ projectFiles, onAddBibEntry }: AddReferencePanelProps) {
  const { locale } = useLocale();
  const t = referencesCopy(locale).add;
  const [identifier, setIdentifier] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CitationLookupResponse | null>(null);
  const [copied, setCopied] = useState<CopyTarget | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const bibFiles = useMemo(() => projectFiles.filter((f) => isBibFile(f.path)), [projectFiles]);
  const targetBib = bibFiles[0]?.path ?? null;

  const lookup = async () => {
    const value = identifier.trim();
    if (!value) return;
    abortRef.current?.abort();
    const abort = new AbortController();
    abortRef.current = abort;
    setLoading(true);
    setError(null);
    setNotice(null);
    setResult(null);
    try {
      const next = await lookupReference({
        identifier: value,
        bibContent: bibFiles.map((f) => f.content).join("\n"),
        locale,
        signal: abort.signal,
      });
      if (abort.signal.aborted) return;
      if (next.found) setResult(next);
      else
        setError(
          next.reason === "invalid_identifier"
            ? t.invalid
            : next.reason === "unavailable"
              ? t.unavailable
              : t.notFound,
        );
    } catch (err: unknown) {
      if (!abort.signal.aborted) setError(toUserFacingMessage(err, locale));
    } finally {
      if (!abort.signal.aborted) setLoading(false);
    }
  };

  const copy = async (target: CopyTarget) => {
    if (!result) return;
    const key = result.duplicate_key || result.key;
    try {
      await navigator.clipboard.writeText(target === "bibtex" ? result.bibtex : `\\cite{${key}}`);
      setCopied(target);
      window.setTimeout(() => setCopied((c) => (c === target ? null : c)), 1800);
    } catch {
      setError(referencesCopy(locale).copyError);
    }
  };

  const add = () => {
    if (!result || !targetBib || !onAddBibEntry) return;
    if (onAddBibEntry(targetBib, result.bibtex, result.key)) setNotice(t.proposed);
  };

  return (
    <section className="mt-6 border-t border-border/60 pt-4" aria-labelledby="add-reference-title">
      <h3 id="add-reference-title" className="text-sm font-semibold text-foreground">
        {t.title}
      </h3>
      <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">{t.description}</p>

      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void lookup();
        }}
      >
        <label htmlFor="add-reference-id" className="sr-only">
          {t.label}
        </label>
        <input
          id="add-reference-id"
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
          placeholder={t.placeholder}
          autoComplete="off"
          spellCheck={false}
          className="min-w-0 flex-1 rounded-md border border-border/60 bg-background px-2 py-1.5 font-mono text-xs"
        />
        <button
          type="submit"
          disabled={loading || !identifier.trim()}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
        >
          {loading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
          ) : (
            <Search className="h-3.5 w-3.5" aria-hidden />
          )}
          {loading ? t.looking : t.lookup}
        </button>
      </form>

      {error ? (
        <p className="mt-2 text-[11px] text-destructive" role="alert">
          {error}
        </p>
      ) : null}

      {result ? (
        <div
          className="mt-3 space-y-2 rounded-lg border border-border/50 bg-card px-3 py-2"
          aria-live="polite"
        >
          <p className="text-xs font-medium leading-snug text-foreground">{result.title}</p>
          <p className="text-[11px] text-muted-foreground">
            {[
              result.authors.slice(0, 3).join(", ") + (result.authors.length > 3 ? " et al." : ""),
              result.container,
              result.year,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <p className="text-[10px] text-muted-foreground">
            {result.source ? t.sources[result.source] : ""} ·{" "}
            <code className="rounded bg-muted px-1 py-0.5 font-mono">
              {result.duplicate_key || result.key}
            </code>
          </p>
          {result.is_retracted ? (
            <p
              className="flex items-start gap-1.5 rounded border border-destructive/40 bg-destructive/5 px-2 py-1.5 text-[11px] font-medium text-destructive"
              role="alert"
            >
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
              {t.retracted}
            </p>
          ) : null}
          {result.duplicate_key ? (
            <p className="text-[11px] text-amber-700 dark:text-amber-300">
              {t.duplicate(result.duplicate_key)}
            </p>
          ) : null}
          <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-words rounded bg-muted/40 px-2 py-1.5 font-mono text-[10px] leading-relaxed text-foreground/85">
            {result.bibtex}
          </pre>
          <div className="flex flex-wrap gap-2">
            {!result.duplicate_key && targetBib && onAddBibEntry ? (
              <button type="button" className={SECONDARY_BTN} onClick={add}>
                <Plus className="h-3 w-3" />
                {result.is_retracted ? t.addRetracted(targetBib) : t.addTo(targetBib)}
              </button>
            ) : null}
            <button type="button" className={SECONDARY_BTN} onClick={() => void copy("bibtex")}>
              {copied === "bibtex" ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
              {t.copyBibtex}
            </button>
            <button type="button" className={SECONDARY_BTN} onClick={() => void copy("cite")}>
              {copied === "cite" ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
              {t.copyCite}
            </button>
          </div>
          {!targetBib ? <p className="text-[11px] text-muted-foreground">{t.noBibFile}</p> : null}
          {notice ? <p className="text-[11px] text-muted-foreground">{notice}</p> : null}
        </div>
      ) : null}
    </section>
  );
}
