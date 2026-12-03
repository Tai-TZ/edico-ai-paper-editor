import { Check, Copy, FilePlus2, Loader2, ListOrdered } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { useLocale } from "@/components/locale-context";
import { Switch } from "@/components/ui/switch";
import {
  formatReferences,
  REFERENCE_STYLES,
  referencesAsText,
  referenceStyleFromProfile,
  type CitationFormatResponse,
  type ReferenceStyle,
} from "@/lib/api/citation-format-api";
import { toUserFacingMessage } from "@/lib/api/api-errors";
import { fetchResearcherProfile } from "@/lib/api/profile-api";
import { isBibFile, isTexFile, type ProjectFile } from "@/lib/project-store";
import { referencesCopy } from "@/lib/references-i18n";
import { cn } from "@/lib/utils";

type CopyTarget = "text" | "latex";

type ReferencesPanelProps = {
  projectFiles: ProjectFile[];
  mainFile: string;
  /** Propose the `thebibliography` block as a pending edit; false when there is nowhere to put it. */
  onInsertBibliography?: (block: string, styleLabel: string) => boolean;
};

const SECONDARY_BTN =
  "inline-flex items-center gap-1 rounded border border-border px-2 py-1 text-[10px] font-medium text-muted-foreground transition hover:bg-secondary disabled:opacity-50";

/** Deterministic IEEE / APA / Vancouver reference list from the project's .bib files. */
export function ReferencesPanel({
  projectFiles,
  mainFile,
  onInsertBibliography,
}: ReferencesPanelProps) {
  const { locale } = useLocale();
  const t = referencesCopy(locale);
  const [style, setStyle] = useState<ReferenceStyle>("ieee");
  const [includeUncited, setIncludeUncited] = useState(false);
  const [sentenceCase, setSentenceCase] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CitationFormatResponse | null>(null);
  const [copied, setCopied] = useState<CopyTarget | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const styleTouched = useRef(false);
  const abortRef = useRef<AbortController | null>(null);

  // Default to the researcher's preferred citation style, unless they already picked one here.
  useEffect(() => {
    let cancelled = false;
    fetchResearcherProfile()
      .then((profile) => {
        if (!cancelled && !styleTouched.current) {
          setStyle(referenceStyleFromProfile(profile.citation_style));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      abortRef.current?.abort();
    };
  }, []);

  const bibContent = useMemo(
    () =>
      projectFiles
        .filter((f) => isBibFile(f.path))
        .map((f) => f.content)
        .join("\n"),
    [projectFiles],
  );
  // Main file first so numbering follows the reading order of the manuscript.
  const latexContent = useMemo(() => {
    const tex = projectFiles.filter((f) => isTexFile(f.path));
    const main = tex.filter((f) => f.path === mainFile);
    return [...main, ...tex.filter((f) => f.path !== mainFile)].map((f) => f.content).join("\n");
  }, [projectFiles, mainFile]);
  const hasBib = bibContent.trim().length > 0;

  const run = async (
    nextStyle = style,
    nextIncludeUncited = includeUncited,
    nextSentenceCase = sentenceCase,
  ) => {
    abortRef.current?.abort();
    const abort = new AbortController();
    abortRef.current = abort;
    setLoading(true);
    setError(null);
    setNotice(null);
    try {
      const next = await formatReferences({
        style: nextStyle,
        latexContent,
        bibContent,
        includeUncited: nextIncludeUncited,
        sentenceCase: nextSentenceCase,
        locale,
        signal: abort.signal,
      });
      if (!abort.signal.aborted) setResult(next);
    } catch (err: unknown) {
      if (abort.signal.aborted) return;
      setError(toUserFacingMessage(err, locale));
    } finally {
      if (!abort.signal.aborted) setLoading(false);
    }
  };

  const changeStyle = (next: ReferenceStyle) => {
    styleTouched.current = true;
    setStyle(next);
    if (result) void run(next);
  };

  const changeIncludeUncited = (next: boolean) => {
    setIncludeUncited(next);
    if (result) void run(style, next);
  };

  const changeSentenceCase = (next: boolean) => {
    setSentenceCase(next);
    if (result) void run(style, includeUncited, next);
  };

  const copy = async (target: CopyTarget) => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(
        target === "text" ? referencesAsText(result.references) : result.thebibliography,
      );
      setCopied(target);
      window.setTimeout(() => setCopied((c) => (c === target ? null : c)), 1800);
    } catch {
      setError(t.copyError);
    }
  };

  const insert = () => {
    if (!result?.thebibliography || !onInsertBibliography) return;
    const inserted = onInsertBibliography(result.thebibliography, t.styles[result.style]);
    setNotice(inserted ? t.inserted : t.noAnchor);
  };

  return (
    <section className="mt-6 border-t border-border/60 pt-4" aria-labelledby="references-title">
      <h3 id="references-title" className="text-sm font-semibold text-foreground">
        {t.title}
      </h3>
      <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">{t.description}</p>

      <div className="mt-3 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1" role="radiogroup" aria-label={t.styleLabel}>
          {REFERENCE_STYLES.map((s) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={style === s}
              onClick={() => changeStyle(s)}
              className={cn(
                "rounded-md border px-2 py-1 text-[11px] font-medium transition",
                style === s
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border text-muted-foreground hover:bg-secondary",
              )}
            >
              {t.styles[s]}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2 text-[11px] text-muted-foreground">
          <Switch
            checked={includeUncited}
            onCheckedChange={changeIncludeUncited}
            aria-label={t.includeUncited}
          />
          {t.includeUncited}
        </label>
        {style === "apa" || style === "vancouver" ? (
          <label
            className="flex items-center gap-2 text-[11px] text-muted-foreground"
            title={t.sentenceCaseHint}
          >
            <Switch
              checked={sentenceCase}
              onCheckedChange={changeSentenceCase}
              aria-label={t.sentenceCase}
            />
            {t.sentenceCase}
          </label>
        ) : null}
      </div>
      {sentenceCase && (style === "apa" || style === "vancouver") ? (
        <p className="mt-1 text-[10px] leading-relaxed text-muted-foreground">
          {t.sentenceCaseHint}
        </p>
      ) : null}

      <button
        type="button"
        onClick={() => void run()}
        disabled={loading || !hasBib}
        className="mt-3 inline-flex items-center gap-2 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
      >
        {loading ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
        ) : (
          <ListOrdered className="h-3.5 w-3.5" aria-hidden />
        )}
        {loading ? t.formatting : t.format}
      </button>

      {!hasBib ? <p className="mt-2 text-[11px] text-muted-foreground">{t.noBib}</p> : null}
      {error ? (
        <p className="mt-2 text-[11px] text-destructive" role="alert">
          {error}
        </p>
      ) : null}

      {result ? (
        <div className="mt-3 space-y-3" aria-live="polite">
          {result.missing_keys.length ? (
            <p className="rounded-md border border-destructive/30 bg-destructive/5 px-2.5 py-1.5 text-[11px] text-destructive">
              {t.missingKeys(result.missing_keys.join(", "))}
            </p>
          ) : null}

          {result.references.length === 0 ? (
            <p className="text-[11px] text-muted-foreground">{t.empty}</p>
          ) : (
            <>
              <ol className="space-y-2">
                {result.references.map((ref) => (
                  <li
                    key={ref.key}
                    className="rounded-lg border border-border/50 bg-card px-3 py-2 text-xs leading-relaxed"
                  >
                    <p className="text-foreground">
                      {ref.label ? (
                        <span className="mr-1.5 tabular-nums text-muted-foreground">
                          {ref.label}
                        </span>
                      ) : null}
                      {ref.parts.map((part, i) =>
                        part.italic ? (
                          <em key={i}>{part.text}</em>
                        ) : (
                          <span key={i}>{part.text}</span>
                        ),
                      )}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] text-muted-foreground">
                      <code className="rounded bg-muted px-1 py-0.5 font-mono">{ref.key}</code>
                      {!ref.cited ? <span>{t.uncited}</span> : null}
                      {ref.warnings.length ? (
                        <span className="text-amber-700 dark:text-amber-300">
                          {t.missingFields(ref.warnings.join(", "))}
                        </span>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ol>

              <div className="flex flex-wrap gap-2">
                <button type="button" className={SECONDARY_BTN} onClick={() => void copy("text")}>
                  {copied === "text" ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  {copied === "text" ? t.copied : t.copyText}
                </button>
                <button type="button" className={SECONDARY_BTN} onClick={() => void copy("latex")}>
                  {copied === "latex" ? (
                    <Check className="h-3 w-3" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  {copied === "latex" ? t.copied : t.copyLatex}
                </button>
                {onInsertBibliography ? (
                  <button type="button" className={SECONDARY_BTN} onClick={insert}>
                    <FilePlus2 className="h-3 w-3" />
                    {t.insert}
                  </button>
                ) : null}
              </div>
              {notice ? <p className="text-[11px] text-muted-foreground">{notice}</p> : null}
              <p className="text-[10px] leading-relaxed text-muted-foreground">
                {t.bibtexHint(result.bibtex_style)} {t.urlHint}
                {style !== "ieee" ? ` ${t.titleCaseNote}` : ""}
              </p>
            </>
          )}
        </div>
      ) : null}
    </section>
  );
}
