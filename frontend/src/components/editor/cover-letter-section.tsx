import { Check, Copy, Download, ExternalLink, Loader2, Mail, Sparkles } from "lucide-react";
import { useEffect, useId, useState, type ReactNode } from "react";

import { useLocale } from "@/components/locale-context";
import { letterAsWord, readPaperFacts } from "@/lib/api/cover-letter-api";
import type { TargetVenue } from "@/lib/api/research-api";
import {
  ARTICLE_TYPES,
  JOURNAL_LIMIT,
  ONE_PAGE_WORDS,
  STATEMENTS,
  TEXT_LIMITS,
  TITLE_LIMIT,
  coverLetterFilename,
  letterLanguage,
  letterSubject,
  letterText,
  missingParts,
  newCoverLetter,
  publisherAdvice,
  repeats,
  wordCount,
  type ArticleType,
  type CoverLetter,
  type LetterSource,
} from "@/lib/cover-letter";
import { coverLetterCopy } from "@/lib/cover-letter-i18n";
import { controlsCopy } from "@/lib/controls-i18n";
import type { UiLanguage } from "@/lib/locale-store";
import type { ProjectFile } from "@/lib/project-store";
import { manuscriptSource } from "@/lib/research";
import { getCachedProfile } from "@/lib/researcher-profile";
import { saveBlob } from "@/lib/save-file";
import { useStableCallback } from "@/lib/use-stable-callback";
import { useCoverLetter, type LetterSaveState } from "./use-cover-letter";

const INPUT =
  "w-full rounded-md border border-border/60 bg-background px-2 py-1.5 text-xs text-foreground";
const BUTTON =
  "inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-foreground transition hover:bg-secondary disabled:opacity-50";
const LINK = "inline-flex items-center gap-1 font-medium text-primary hover:underline";

type Props = {
  saved: CoverLetter | null;
  onSave: (letter: CoverLetter) => Promise<unknown>;
  venue: TargetVenue | null;
  /** The text files as they are in the editor. */
  currentFiles: () => ProjectFile[];
  mainFile: string;
  /** Writes a question in the chat box. */
  onAskDico: (question: string) => void;
};

/** The letter to the editor, beside the checks before submitting. Nothing is added to the paper. */
export function CoverLetterSection(props: Props) {
  const { locale } = useLocale();
  const t = coverLetterCopy(locale);
  const [open, setOpen] = useState(false);
  return (
    <section
      aria-labelledby="cover-letter-title"
      className="mb-4 rounded-lg border border-border/60 bg-card px-3 py-2 text-xs"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3
            id="cover-letter-title"
            className="flex items-center gap-1.5 text-sm font-semibold text-foreground"
          >
            <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden />
            {t.title}
          </h3>
          <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">{t.intro}</p>
        </div>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className={`${BUTTON} shrink-0`}
        >
          {open ? t.close : props.saved ? t.open : t.start}
        </button>
      </div>
      {open ? <LetterForm {...props} /> : null}
    </section>
  );
}

function LetterForm({ saved, onSave, venue, currentFiles, mainFile, onAskDico }: Props) {
  const { locale } = useLocale();
  const t = coverLetterCopy(locale);
  const { letter: written, change, saveState, saveNow } = useCoverLetter({ saved, onSave });
  const [blank] = useState(() => newCoverLetter(getCachedProfile()));
  const letter = written ?? blank;
  const { facts, failed: noFacts } = usePaperFacts(currentFiles, mainFile, locale);

  const source: LetterSource = {
    ...facts,
    journal: venue?.name ?? "",
    publisher: venue?.publisher ?? "",
  };
  const { title, journal } = letterSubject(letter, source);
  const language = letterLanguage(letter, source);
  const advice = publisherAdvice(source.publisher);
  const update = (patch: Partial<CoverLetter>) => change({ ...letter, ...patch });

  const textField = (key: "editor" | "name" | "affiliation" | "email") => (
    <Field {...t.fields[key]}>
      {(field) => (
        <input
          {...field}
          type={key === "email" ? "email" : "text"}
          value={letter[key]}
          maxLength={TEXT_LIMITS[key]}
          onChange={(event) => update({ [key]: event.target.value })}
          className={INPUT}
        />
      )}
    </Field>
  );
  const paragraph = (key: "study" | "findings" | "fit" | "notes") => (
    <Field
      {...t.fields[key]}
      warning={repeats(letter[key], facts.abstract) ? t.copiedFromAbstract : undefined}
    >
      {(field) => (
        <textarea
          {...field}
          rows={3}
          value={letter[key]}
          maxLength={TEXT_LIMITS[key]}
          onChange={(event) => update({ [key]: event.target.value })}
          className={`${INPUT} resize-y leading-relaxed`}
        />
      )}
    </Field>
  );

  return (
    <div className="mt-3 space-y-4 border-t border-border/60 pt-3">
      <p className="text-[11px] leading-relaxed text-muted-foreground">
        {advice ? t.advice[advice.id] : t.checkFirst}{" "}
        {advice ? (
          <a href={advice.url} target="_blank" rel="noopener noreferrer" className={LINK}>
            {t.adviceLink}
            <ExternalLink className="h-3 w-3" aria-hidden />
          </a>
        ) : null}
      </p>
      {noFacts ? (
        <p className="text-[11px] text-destructive" role="alert">
          {t.noFacts}
        </p>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2">
        <Field {...t.fields.journal}>
          {(field) => (
            <input
              {...field}
              value={letter.journal ?? source.journal}
              maxLength={JOURNAL_LIMIT}
              onChange={(event) => update({ journal: event.target.value })}
              className={INPUT}
            />
          )}
        </Field>
        {textField("editor")}
        <Field {...t.fields.title}>
          {(field) => (
            <input
              {...field}
              value={letter.title ?? source.title}
              maxLength={TITLE_LIMIT}
              onChange={(event) => update({ title: event.target.value })}
              className={INPUT}
            />
          )}
        </Field>
        <Field {...t.fields.articleType}>
          {(field) => (
            <select
              {...field}
              value={letter.articleType}
              onChange={(event) => update({ articleType: event.target.value as ArticleType })}
              className={INPUT}
            >
              {ARTICLE_TYPES.map((type) => (
                <option key={type} value={type}>
                  {t.articleTypes[type]}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>

      <div className="space-y-3">
        {facts.abstract ? (
          <details>
            <summary className="cursor-pointer text-[11px] font-medium text-foreground">
              {t.abstract}
            </summary>
            <p className="mt-1 border-l-2 border-border pl-3 text-[11px] leading-relaxed text-muted-foreground">
              {facts.abstract}
            </p>
          </details>
        ) : null}
        {paragraph("study")}
        {paragraph("findings")}
        {paragraph("fit")}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <button
            type="button"
            onClick={() => onAskDico(t.draftRequest(journal, language))}
            className={BUTTON}
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden />
            {t.draft}
          </button>
          <span className="text-[11px] text-muted-foreground">{t.draftHint}</span>
        </div>
        {paragraph("notes")}
      </div>

      <fieldset>
        <legend className="font-medium text-foreground">{t.statements}</legend>
        <p className="mt-0.5 text-[11px] text-muted-foreground">{t.statementsHint}</p>
        <div className="mt-1.5 space-y-1.5">
          {STATEMENTS.map((id) => (
            <label key={id} className="flex items-start gap-2 leading-relaxed text-foreground">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={letter.statements.includes(id)}
                onChange={(event) =>
                  update({
                    statements: STATEMENTS.filter((other) =>
                      other === id ? event.target.checked : letter.statements.includes(other),
                    ),
                  })
                }
              />
              {t.statement[id]}
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="mb-1.5 font-medium text-foreground">{t.sender}</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {textField("name")}
          {textField("email")}
          {textField("affiliation")}
        </div>
      </fieldset>

      <LetterPreview
        letter={letter}
        source={source}
        language={language}
        onLanguage={(chosen) => update({ language: chosen })}
        filename={coverLetterFilename(title)}
      />
      {written ? <SaveState state={saveState} onRetry={saveNow} /> : null}
    </div>
  );
}

function LetterPreview({
  letter,
  source,
  language,
  onLanguage,
  filename,
}: {
  letter: CoverLetter;
  source: LetterSource;
  language: UiLanguage;
  onLanguage: (language: UiLanguage) => void;
  filename: string;
}) {
  const { locale } = useLocale();
  const t = coverLetterCopy(locale);
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [today] = useState(() => new Date());

  const text = letterText(letter, source, today);
  const missing = missingParts(letter, source);
  const words = wordCount(text);

  const copy = async () => {
    setError(null);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError(t.copyFailed);
    }
  };
  const download = async () => {
    setError(null);
    setDownloading(true);
    try {
      saveBlob(await letterAsWord(text, locale), filename);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div>
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-medium text-foreground">{t.preview}</h4>
        <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
          {t.language}
          <select
            value={language}
            onChange={(event) => onLanguage(event.target.value as UiLanguage)}
            className="rounded border border-border/60 bg-background px-1.5 py-1 text-xs text-foreground"
          >
            {(["en", "vi"] as const).map((option) => (
              <option key={option} value={option}>
                {t.languages[option]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div
        lang={language}
        className="whitespace-pre-wrap break-words rounded-md border border-border/60 bg-background px-4 py-3 font-serif text-[13px] leading-relaxed text-foreground"
      >
        {text}
      </div>
      <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground" role="status">
        {missing.length ? t.missing(missing) : t.complete}{" "}
        {words > ONE_PAGE_WORDS ? `${t.length(words)} ${t.long}` : t.length(words)}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => void copy()} className={BUTTON}>
          {copied ? (
            <Check className="h-3.5 w-3.5" aria-hidden />
          ) : (
            <Copy className="h-3.5 w-3.5" aria-hidden />
          )}
          {copied ? t.copied : t.copy}
        </button>
        <button
          type="button"
          disabled={downloading}
          onClick={() => void download()}
          className={BUTTON}
        >
          {downloading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
          ) : (
            <Download className="h-3.5 w-3.5" aria-hidden />
          )}
          {downloading ? t.downloading : t.download}
        </button>
      </div>
      {error ? (
        <p className="mt-2 text-[11px] text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function SaveState({ state, onRetry }: { state: LetterSaveState; onRetry: () => void }) {
  const { locale } = useLocale();
  const t = coverLetterCopy(locale);
  if (state !== "failed") {
    return (
      <p className="text-[11px] text-muted-foreground">{state === "saved" ? t.saved : t.saving}</p>
    );
  }
  return (
    <p className="text-[11px] text-destructive" role="alert">
      {t.saveFailed}{" "}
      <button type="button" onClick={onRetry} className="font-medium underline">
        {controlsCopy(locale).tryAgain}
      </button>
    </p>
  );
}

type FieldProps = { id: string; "aria-describedby": string | undefined };

function Field({
  label,
  hint,
  warning,
  children,
}: {
  label: string;
  hint?: string;
  warning?: string;
  children: (field: FieldProps) => ReactNode;
}) {
  const id = useId();
  const described = [hint && `${id}-hint`, warning && `${id}-warning`].filter(Boolean).join(" ");
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="font-medium text-foreground">
        {label}
      </label>
      {children({ id, "aria-describedby": described || undefined })}
      {hint ? (
        <p id={`${id}-hint`} className="text-[11px] leading-relaxed text-muted-foreground">
          {hint}
        </p>
      ) : null}
      {warning ? (
        <p
          id={`${id}-warning`}
          className="text-[11px] leading-relaxed text-amber-700 dark:text-amber-400"
        >
          {warning}
        </p>
      ) : null}
    </div>
  );
}

/** Title and abstract of the paper, read when the letter is opened. */
function usePaperFacts(currentFiles: () => ProjectFile[], mainFile: string, locale: UiLanguage) {
  const [facts, setFacts] = useState({ title: "", abstract: "" });
  const [failed, setFailed] = useState(false);
  const load = useStableCallback((signal: AbortSignal) =>
    readPaperFacts(manuscriptSource(currentFiles(), mainFile), locale, signal),
  );
  useEffect(() => {
    const leaving = new AbortController();
    load(leaving.signal).then(setFacts, () => {
      if (!leaving.signal.aborted) setFailed(true);
    });
    return () => leaving.abort();
  }, [load]);
  return { facts, failed };
}
