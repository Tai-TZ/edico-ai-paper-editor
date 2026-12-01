import { AlertTriangle, Check, FileUp, Loader2, MinusCircle } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { useLocale } from "@/components/locale-context";
import { lookupReference } from "@/lib/api/citation-format-api";
import {
  detectFormat,
  MAX_IDENTIFIERS,
  normalizeDoi,
  parseBibtex,
  parseIdentifiers,
  parseRis,
  planImport,
  type ImportFormat,
  type ImportedEntry,
  type Planned,
} from "@/lib/bib-import";
import { isBibFile, type ProjectFile } from "@/lib/project-store";
import { referencesCopy } from "@/lib/references-i18n";

type FailReason = "invalid_identifier" | "not_found" | "unavailable" | "error";

type Props = {
  projectFiles: ProjectFile[];
  /** Propose appending `entries` (BibTeX text) to the .bib at `path` behind Accept/Reject. */
  onAddBibEntries?: (path: string, entries: string, count: number) => boolean;
};

const inputClass =
  "w-full rounded-md border border-border/60 bg-background px-2 py-1.5 font-mono text-[11px] leading-relaxed";

/** Paste BibTeX, RIS or a DOI/arXiv list; see what is new; add it all as one reviewed edit. */
export function ImportReferencesPanel({ projectFiles, onAddBibEntries }: Props) {
  const { locale } = useLocale();
  const t = referencesCopy(locale).bulk;
  const bibFiles = useMemo(() => projectFiles.filter((f) => isBibFile(f.path)), [projectFiles]);
  const [raw, setRaw] = useState("");
  const [target, setTarget] = useState<string | null>(null);
  const [format, setFormat] = useState<ImportFormat | null>(null);
  const [plan, setPlan] = useState<Planned[] | null>(null);
  const [failures, setFailures] = useState<{ id: string; reason: FailReason }[]>([]);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  const path = target && bibFiles.some((f) => f.path === target) ? target : bibFiles[0]?.path;
  const existingBib = bibFiles.map((f) => f.content).join("\n");

  const reset = () => {
    abortRef.current?.abort();
    setPlan(null);
    setFailures([]);
    setProgress(null);
    setNote(null);
  };

  const read = async () => {
    reset();
    const text = raw.trim();
    if (!text) return;
    const detected = detectFormat(text);
    setFormat(detected);
    if (detected !== "identifiers") {
      const entries = detected === "bibtex" ? parseBibtex(text) : parseRis(text);
      setPlan(planImport(entries, existingBib));
      if (!entries.length) setNote(t.nothing);
      return;
    }
    const ids = parseIdentifiers(text);
    if (!ids.length) {
      setNote(t.nothing);
      return;
    }
    if (ids.length > MAX_IDENTIFIERS) setNote(t.tooMany(MAX_IDENTIFIERS));
    const batch = ids.slice(0, MAX_IDENTIFIERS);
    const abort = new AbortController();
    abortRef.current = abort;
    const found: ImportedEntry[] = [];
    const failed: { id: string; reason: FailReason }[] = [];
    // One at a time: the registries are shared and the server limits lookups per minute.
    for (let i = 0; i < batch.length; i += 1) {
      setProgress({ done: i, total: batch.length });
      const id = batch[i]!;
      try {
        const res = await lookupReference({
          identifier: id,
          bibContent: existingBib,
          locale,
          signal: abort.signal,
        });
        if (res.found) {
          found.push({
            key: res.key,
            bibtex: res.bibtex,
            title: res.title,
            doi: normalizeDoi(res.identifier_type === "doi" ? res.identifier : res.bibtex),
          });
        } else failed.push({ id, reason: res.reason ?? "not_found" });
      } catch {
        if (abort.signal.aborted) return;
        failed.push({ id, reason: "error" });
      }
    }
    setProgress(null);
    setFailures(failed);
    setPlan(planImport(found, existingBib));
  };

  const fresh = plan?.filter((p) => p.status === "new") ?? [];

  const add = () => {
    if (!path || !fresh.length || !onAddBibEntries) return;
    const text = fresh.map((p) => p.entry.bibtex.trim()).join("\n\n");
    if (onAddBibEntries(path, text, fresh.length)) {
      setNote(t.proposed(fresh.length));
      setPlan(null);
      setRaw("");
    }
  };

  return (
    <section
      className="mt-6 border-t border-border/60 pt-4"
      aria-labelledby="import-references-title"
    >
      <h3 id="import-references-title" className="text-sm font-semibold text-foreground">
        {t.title}
      </h3>
      <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">{t.description}</p>
      <label htmlFor="import-references-text" className="sr-only">
        {t.label}
      </label>
      <textarea
        id="import-references-text"
        className={`${inputClass} mt-3 min-h-24`}
        value={raw}
        placeholder={t.placeholder}
        spellCheck={false}
        maxLength={1_000_000}
        onChange={(e) => {
          setRaw(e.target.value);
          if (plan) reset();
        }}
      />
      <div className="mt-2 flex items-center gap-2">
        <button
          type="button"
          className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
          disabled={!raw.trim() || progress !== null}
          onClick={() => void read()}
        >
          {progress ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
          ) : (
            <FileUp className="h-3.5 w-3.5" aria-hidden />
          )}
          {progress ? t.reading(progress.done + 1, progress.total) : t.read}
        </button>
        {format && plan ? (
          <span className="text-[11px] text-muted-foreground">{t.formats[format]}</span>
        ) : null}
      </div>
      {note ? (
        <p className="mt-2 text-[11px] text-muted-foreground" role="status">
          {note}
        </p>
      ) : null}

      {plan && (plan.length || failures.length) ? (
        <ul className="mt-3 max-h-72 space-y-1 overflow-auto rounded-lg border border-border/50 bg-card p-2">
          {plan.map((item, index) => (
            <li key={`${item.entry.key}-${index}`} className="flex items-start gap-2 text-[11px]">
              {item.status === "new" ? (
                <Check
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600"
                  aria-label={t.newEntry}
                />
              ) : (
                <MinusCircle
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground"
                  aria-hidden
                />
              )}
              <span className="min-w-0">
                <span className="font-mono text-foreground">{item.entry.key}</span>
                {item.entry.title ? (
                  <span className="text-muted-foreground"> · {item.entry.title}</span>
                ) : null}
                {item.status === "new" && item.renamedFrom ? (
                  <span className="block text-amber-700 dark:text-amber-400">
                    {t.renamed(item.renamedFrom)}
                  </span>
                ) : null}
                {item.status === "duplicate" ? (
                  <span className="block text-muted-foreground">
                    {t.duplicate(item.existingKey)}
                  </span>
                ) : null}
              </span>
            </li>
          ))}
          {failures.map((fail) => (
            <li key={fail.id} className="flex items-start gap-2 text-[11px]">
              <AlertTriangle
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-destructive"
                aria-label={t.failed}
              />
              <span className="font-mono">{fail.id}</span>
              <span className="text-muted-foreground">· {t.failReasons[fail.reason]}</span>
            </li>
          ))}
        </ul>
      ) : null}

      {fresh.length ? (
        bibFiles.length ? (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {bibFiles.length > 1 ? (
              <label className="flex items-center gap-1 text-[11px] text-muted-foreground">
                {t.target}
                <select
                  className="rounded border border-border/60 bg-background px-1 py-0.5 font-mono text-[11px]"
                  value={path}
                  onChange={(e) => setTarget(e.target.value)}
                >
                  {bibFiles.map((f) => (
                    <option key={f.path} value={f.path}>
                      {f.path}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <button
              type="button"
              className="rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
              disabled={!onAddBibEntries}
              onClick={add}
            >
              {t.add(fresh.length, path ?? "")}
            </button>
          </div>
        ) : (
          <p className="mt-2 text-[11px] text-muted-foreground">
            {referencesCopy(locale).add.noBibFile}
          </p>
        )
      ) : null}
    </section>
  );
}
