import { useId } from "react";
import { CaseSensitive, ChevronDown, ChevronUp, Replace, WholeWord, X } from "lucide-react";

import { useLocale } from "@/components/locale-context";
import { projectSearchCopy } from "@/lib/project-search-i18n";
import { SEARCH_INPUT_ATTRIBUTE, type ProjectSearch } from "../state/useProjectSearch";

const fieldClass =
  "min-w-0 flex-1 rounded border border-border/70 bg-background px-2 py-1.5 font-mono text-xs";
const iconClass =
  "flex h-7 w-7 shrink-0 items-center justify-center rounded text-muted-foreground transition hover:bg-secondary hover:text-foreground disabled:opacity-40 aria-pressed:bg-primary/15 aria-pressed:text-primary";

/** Find and replace over every file, docked in the corner of the editor. */
export function ProjectSearchPanel({ search }: { search: ProjectSearch }) {
  const { locale } = useLocale();
  const t = projectSearchCopy(locale);
  const ids = useId();
  if (!search.open) return null;
  const { result, options, setOptions, current } = search;

  return (
    <section
      aria-label={t.title}
      className="absolute right-3 top-2 z-30 flex max-h-[70%] w-[min(24rem,calc(100%-1.5rem))] flex-col rounded-lg border border-border bg-card shadow-lg"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
        event.stopPropagation();
        search.close();
      }}
    >
      <div className="space-y-1.5 border-b border-border/60 p-2">
        <div className="flex items-center gap-1">
          <label htmlFor={`${ids}-find`} className="sr-only">
            {t.find}
          </label>
          <input
            id={`${ids}-find`}
            {...{ [SEARCH_INPUT_ATTRIBUTE]: "" }}
            className={fieldClass}
            value={search.query}
            placeholder={t.title}
            spellCheck={false}
            autoComplete="off"
            onChange={(event) => search.setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
              event.preventDefault();
              search.step(event.shiftKey ? -1 : 1);
            }}
          />
          <button
            type="button"
            className={iconClass}
            aria-pressed={options.caseSensitive}
            aria-label={t.caseSensitive}
            title={t.caseSensitive}
            onClick={() => setOptions({ ...options, caseSensitive: !options.caseSensitive })}
          >
            <CaseSensitive className="h-4 w-4" />
          </button>
          <button
            type="button"
            className={iconClass}
            aria-pressed={options.wholeWord}
            aria-label={t.wholeWord}
            title={t.wholeWord}
            onClick={() => setOptions({ ...options, wholeWord: !options.wholeWord })}
          >
            <WholeWord className="h-4 w-4" />
          </button>
          <button
            type="button"
            className={iconClass}
            aria-label={t.previous}
            title={t.previous}
            disabled={!result.total}
            onClick={() => search.step(-1)}
          >
            <ChevronUp className="h-4 w-4" />
          </button>
          <button
            type="button"
            className={iconClass}
            aria-label={t.next}
            title={t.next}
            disabled={!result.total}
            onClick={() => search.step(1)}
          >
            <ChevronDown className="h-4 w-4" />
          </button>
          <button
            type="button"
            className={iconClass}
            aria-label={t.close}
            title={t.close}
            onClick={search.close}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {search.canEdit ? (
          <div className="flex items-center gap-1">
            <label htmlFor={`${ids}-replace`} className="sr-only">
              {t.replaceWith}
            </label>
            <input
              id={`${ids}-replace`}
              className={fieldClass}
              value={search.replacement}
              placeholder={t.replaceWith}
              spellCheck={false}
              autoComplete="off"
              onChange={(event) => search.setReplacement(event.target.value)}
            />
            <button
              type="button"
              className="shrink-0 rounded bg-primary px-2.5 py-1.5 text-xs font-medium text-primary-foreground transition hover:bg-primary/90 disabled:opacity-50"
              disabled={!result.total || search.stale}
              title={t.replaceHint}
              onClick={() => search.replace()}
            >
              {t.replaceAll}
            </button>
          </div>
        ) : null}
        <p className="text-[11px] text-muted-foreground" aria-live="polite">
          {!search.query || search.stale
            ? "\u00a0"
            : result.total
              ? t.count(result.total, result.files.length, result.truncated)
              : t.none}
        </p>
      </div>
      {result.total ? (
        <div className="soft-scrollbar min-h-0 overflow-y-auto pb-1">
          {result.files.map(({ path, matches }) => (
            <div key={path}>
              <div className="sticky top-0 flex items-center gap-2 bg-card px-2 py-1 text-[11px] font-medium">
                <span className="min-w-0 flex-1 truncate">{path}</span>
                <span className="text-muted-foreground">{matches.length}</span>
                {search.canEdit ? (
                  <button
                    type="button"
                    className={iconClass}
                    aria-label={t.replaceFile(path)}
                    title={t.replaceFile(path)}
                    disabled={search.stale}
                    onClick={() => search.replace(path)}
                  >
                    <Replace className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>
              {matches.map((match) => (
                <button
                  key={match.start}
                  type="button"
                  aria-current={
                    (current?.path === path && current.start === match.start) || undefined
                  }
                  className="flex w-full items-baseline gap-2 px-2 py-1 text-left font-mono text-[11px] transition hover:bg-secondary aria-[current=true]:bg-primary/10"
                  onClick={() => search.reveal(path, match)}
                >
                  <span className="w-8 shrink-0 text-right text-muted-foreground">
                    {match.line}
                  </span>
                  <span className="min-w-0 flex-1 truncate">
                    {match.excerpt.slice(0, match.excerptStart)}
                    <mark className="rounded-sm bg-primary/25 text-foreground">
                      {match.excerpt.slice(match.excerptStart, match.excerptEnd)}
                    </mark>
                    {match.excerpt.slice(match.excerptEnd)}
                  </span>
                </button>
              ))}
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}
