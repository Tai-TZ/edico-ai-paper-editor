import { AlertTriangle, BookUp, CheckCircle2, Loader2 } from "lucide-react";
import { useState } from "react";

import { useLocale } from "@/components/locale-context";
import { lookupReference } from "@/lib/api/citation-format-api";
import { toUserFacingMessage } from "@/lib/api/api-errors";
import {
  checkReferenceHealth,
  type ReferenceHealthEntry,
  type ResearchReferencesResponse,
  type SuggestedWork,
} from "@/lib/api/research-api";
import { isBibFile, type ProjectFile } from "@/lib/project-store";
import { bibFileWithKey, bibSource } from "@/lib/research";
import { researchCopy } from "@/lib/research-i18n";
import { RunButton } from "./research-controls";
import { ResearchWorkCard } from "./research-work-card";
import { useAddWorkToBib, useResearchRequest } from "./use-research";

type ReferencesSectionProps = {
  projectId: string;
  projectFiles: ProjectFile[];
  onAddBibEntry?: (path: string, entry: string, key: string) => boolean;
  /** Propose replacing entry `key` in the .bib at `path` with `entry` (re-keyed to `key`). */
  onReplaceBibEntry?: (path: string, key: string, entry: string) => boolean;
};

const pct = (share: number) => `${Math.round(share * 100)}%`;

/** Reference health: retractions, published versions of preprints, age, and works you may be missing. */
export function ResearchReferencesSection({
  projectId,
  projectFiles,
  onAddBibEntry,
  onReplaceBibEntry,
}: ReferencesSectionProps) {
  const { locale } = useLocale();
  const t = researchCopy(locale).references;
  const { result, loading, error, run } = useResearchRequest<ResearchReferencesResponse>(
    `${projectId}:references`,
    locale,
  );
  const adder = useAddWorkToBib(projectFiles, locale, onAddBibEntry);
  const hasBib = projectFiles.some((f) => isBibFile(f.path));

  const retracted = result?.entries.filter((e) => e.is_retracted) ?? [];
  const published = result?.entries.filter((e) => e.published_version) ?? [];
  const doiFound = result?.entries.filter((e) => e.doi_suggestion && !e.published_version) ?? [];
  const notFound = result?.entries.filter((e) => e.status === "not_found") ?? [];
  const noIdentifier = result?.entries.filter((e) => e.status === "no_identifier") ?? [];

  return (
    <section aria-labelledby="research-references-title">
      <h3 id="research-references-title" className="text-sm font-semibold text-foreground">
        {t.title}
      </h3>
      <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">{t.description}</p>
      <form
        className="mt-3 flex items-center justify-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void run((signal) =>
            checkReferenceHealth({ bibContent: bibSource(projectFiles), locale, signal }),
          );
        }}
      >
        {!hasBib ? <span className="text-[11px] text-muted-foreground">{t.noBib}</span> : null}
        <RunButton loading={loading} disabled={!hasBib} />
      </form>

      {error ? (
        <p className="mt-2 text-[11px] text-destructive" role="alert">
          {error}
        </p>
      ) : null}

      {result ? (
        <div className="mt-3 space-y-4" aria-live="polite">
          <p className="text-[11px] text-muted-foreground">
            {t.summary(result.checked, result.total, result.found)}
          </p>

          {retracted.length ? (
            <div className="rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2">
              <h4 className="flex items-center gap-1.5 text-xs font-semibold text-destructive">
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden />
                {t.retractedTitle}
              </h4>
              <p className="mt-1 text-[11px] text-foreground/85">{t.retractedBody}</p>
              <ul className="mt-1.5 space-y-1 text-[11px]">
                {retracted.map((entry) => (
                  <EntryLine key={entry.key} entry={entry} />
                ))}
              </ul>
            </div>
          ) : null}

          {published.length ? (
            <div>
              <h4 className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <BookUp className="h-3.5 w-3.5" aria-hidden />
                {t.publishedTitle}
              </h4>
              <ul className="mt-1.5 space-y-2">
                {published.map((entry) => (
                  <ReplaceFromDoiRow
                    key={entry.key}
                    entry={entry}
                    doi={entry.published_version!.doi}
                    body={t.publishedBody(
                      entry.published_version!.venue,
                      entry.published_version!.year ? String(entry.published_version!.year) : "",
                    )}
                    actionLabel={t.usePublished}
                    projectFiles={projectFiles}
                    onReplaceBibEntry={onReplaceBibEntry}
                  />
                ))}
              </ul>
            </div>
          ) : null}

          {doiFound.length ? (
            <div>
              <h4 className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <BookUp className="h-3.5 w-3.5" aria-hidden />
                {t.doiFoundTitle}
              </h4>
              <p className="mt-1 text-[11px] text-muted-foreground">{t.doiFoundBody}</p>
              <ul className="mt-1.5 space-y-2">
                {doiFound.map((entry) => (
                  <ReplaceFromDoiRow
                    key={entry.key}
                    entry={entry}
                    doi={entry.doi_suggestion}
                    body=""
                    actionLabel={t.completeFromDoi}
                    projectFiles={projectFiles}
                    onReplaceBibEntry={onReplaceBibEntry}
                  />
                ))}
              </ul>
            </div>
          ) : null}

          {!retracted.length && !published.length ? (
            <p className="flex items-center gap-1.5 text-[11px] text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
              {t.allGood}
            </p>
          ) : null}

          {result.age.median_year ? (
            <div>
              <h4 className="text-xs font-semibold text-foreground">{t.ageTitle}</h4>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {t.age(
                  String(result.age.median_year),
                  pct(result.age.recent_share),
                  pct(result.age.old_share),
                )}
              </p>
              {result.age.with_year >= 5 && result.age.recent_share < 0.2 ? (
                <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-300">{t.ageOld}</p>
              ) : null}
              {result.age.with_year >= 5 && result.age.old_share > 0.5 ? (
                <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-300">{t.ageStale}</p>
              ) : null}
            </div>
          ) : null}

          {notFound.length ? (
            <p className="text-[11px] text-muted-foreground">
              {t.notFound(notFound.map((e) => e.key).join(", "))}
            </p>
          ) : null}
          {noIdentifier.length ? (
            <p className="text-[11px] text-muted-foreground">
              {t.noIdentifier(noIdentifier.map((e) => e.key).join(", "))}
            </p>
          ) : null}

          <SuggestionList
            title={t.foundationalTitle}
            help={t.foundationalHelp}
            works={result.foundational}
            adder={adder}
          />
          <SuggestionList
            title={t.buildingOnTitle}
            help={t.buildingOnHelp}
            works={result.building_on}
            adder={adder}
          />
        </div>
      ) : null}
    </section>
  );
}

function EntryLine({ entry }: { entry: ReferenceHealthEntry }) {
  return (
    <li>
      <code className="rounded bg-muted px-1 py-0.5 font-mono text-[10px]">{entry.key}</code>{" "}
      <span className="text-foreground">{entry.title}</span>
      {entry.year ? <span className="text-muted-foreground"> ({entry.year})</span> : null}
    </li>
  );
}

/**
 * An entry the registry can complete: look up `doi`, then propose replacing the .bib entry with
 * the registry's BibTeX under the same cite key (Accept/Reject in the editor).
 */
function ReplaceFromDoiRow({
  entry,
  doi,
  body,
  actionLabel,
  projectFiles,
  onReplaceBibEntry,
}: {
  entry: ReferenceHealthEntry;
  doi: string;
  body: string;
  actionLabel: string;
  projectFiles: ProjectFile[];
  onReplaceBibEntry?: (path: string, key: string, entry: string) => boolean;
}) {
  const { locale } = useLocale();
  const copy = researchCopy(locale);
  const [state, setState] = useState<{ loading: boolean; message?: string; error?: boolean }>({
    loading: false,
  });

  const replace = async () => {
    const file = bibFileWithKey(projectFiles, entry.key);
    if (!doi || !onReplaceBibEntry || !file) return;
    setState({ loading: true });
    try {
      const found = await lookupReference({
        identifier: doi,
        bibContent: bibSource(projectFiles),
        locale,
      });
      if (!found.found || !onReplaceBibEntry(file.path, entry.key, found.bibtex)) {
        setState({ loading: false, message: copy.work.lookupFailed, error: true });
        return;
      }
      setState({ loading: false, message: copy.work.proposedUpdate });
    } catch (err: unknown) {
      setState({ loading: false, message: toUserFacingMessage(err, locale), error: true });
    }
  };

  return (
    <li className="rounded-lg border border-border/50 bg-card px-3 py-2 text-xs">
      <ul>
        <EntryLine entry={entry} />
      </ul>
      <p className="mt-1 text-[11px] text-muted-foreground">
        {body}
        {doi ? (
          <>
            {" "}
            <a
              href={`https://doi.org/${doi}`}
              target="_blank"
              rel="noopener noreferrer"
              className="font-mono hover:underline"
            >
              {doi}
            </a>
          </>
        ) : null}
      </p>
      {doi ? (
        <button
          type="button"
          onClick={() => void replace()}
          disabled={state.loading || !onReplaceBibEntry}
          className="mt-1.5 inline-flex items-center gap-1 rounded border border-border px-2 py-0.5 text-[10px] font-medium text-muted-foreground transition hover:bg-secondary disabled:opacity-50"
        >
          {state.loading ? (
            <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
          ) : (
            <BookUp className="h-3 w-3" aria-hidden />
          )}
          {actionLabel}
        </button>
      ) : (
        <p className="mt-1 text-[10px] text-muted-foreground">{copy.references.noDoi}</p>
      )}
      {state.message ? (
        <p
          className={`mt-1 text-[10px] ${state.error ? "text-destructive" : "text-muted-foreground"}`}
          role={state.error ? "alert" : undefined}
        >
          {state.message}
        </p>
      ) : null}
    </li>
  );
}

function SuggestionList({
  title,
  help,
  works,
  adder,
}: {
  title: string;
  help: string;
  works: SuggestedWork[];
  adder: ReturnType<typeof useAddWorkToBib>;
}) {
  const { locale } = useLocale();
  const t = researchCopy(locale).references;
  if (!works.length) return null;
  return (
    <div>
      <h4 className="text-xs font-semibold text-foreground">{title}</h4>
      <p className="text-[10px] text-muted-foreground">{help}</p>
      <ul className="mt-1.5 space-y-2">
        {works.map((work) => (
          <ResearchWorkCard
            key={work.id}
            work={work}
            addState={adder.states[work.id]}
            canAdd={adder.canAdd}
            onAdd={() => void adder.add(work)}
            badge={
              <span className="shrink-0 rounded-full border border-border bg-muted px-2 py-0.5 text-[10px] text-muted-foreground">
                {t.sharedBy(work.shared_by)}
              </span>
            }
          />
        ))}
      </ul>
    </div>
  );
}
