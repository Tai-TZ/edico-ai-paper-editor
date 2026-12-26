import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import type { AskContextValue, AskOutcome, DraftState } from "@/components/ask-context";
import type { CiteWorkHandler } from "@/components/editor/research-cite-section";
import type { AskOptions, AskSource } from "@/lib/ask";
import { askCopy } from "@/lib/ask-i18n";
import { preferredCiteCommand, type CiteTarget } from "@/lib/cite-insert";
import { toUserFacingMessage } from "@/lib/api/api-errors";
import { draftRelatedWork, ResearchError, type ResearchDraft } from "@/lib/api/research-api";
import type { UiLanguage } from "@/lib/locale-store";
import { currentLine, type PaperPassage } from "@/lib/paper-passages";
import { isBibFile, type ProjectFile } from "@/lib/project-store";
import { bibSource, manuscriptSource } from "@/lib/research";
import { researchCopy } from "@/lib/research-i18n";
import { useLatestRef } from "@/lib/use-latest-ref";
import { workBibEntry } from "@/lib/work-bib-entry";

type UseAskActionsOptions = {
  projectId: string | undefined;
  /** The model and strictness the chat uses. */
  llm: { llmProvider?: string; llmModel?: string; integrityStrictness?: string };
  locale: UiLanguage;
  canEdit: boolean;
  chatLoading: boolean;
  projectFiles: ProjectFile[];
  mainFile: string;
  /** A file's text as it is on the screen, unsaved typing included. */
  resolveFileContent: (path: string) => string;
  revealInFile: (path: string, line: number) => void;
  askOptions: AskOptions;
  setAskOptions: (options: AskOptions) => void;
  askQuestion: (question: string) => void;
  /** The sentence selected in the open .tex file, or null. */
  selectedSentence: () => CiteTarget | null;
  citeWork: CiteWorkHandler;
  addBibEntry: (path: string, entry: string, key: string) => boolean;
  proposeRelatedWork: (draft: ResearchDraft, files: string[], bibPath: string) => boolean;
  /** Brings the editor into view (the chat covers it on phones). */
  showEditor: () => void;
};

/** What the sources, passages and follow-up questions of a reply do in this project. */
export function useAskActions(options: UseAskActionsOptions): AskContextValue {
  const { askOptions, setAskOptions, askQuestion, canEdit, chatLoading } = options;
  // Read when a button is pressed, so typing in the editor does not re-render every reply.
  const latest = useLatestRef(options);

  const openPassage = useCallback(
    (passage: PaperPassage) => {
      const { locale, projectFiles, resolveFileContent, revealInFile, showEditor } = latest.current;
      if (!projectFiles.some((f) => f.path === passage.file)) {
        toast.error(askCopy(locale).passages.gone(passage.file));
        return;
      }
      showEditor();
      revealInFile(passage.file, currentLine(resolveFileContent(passage.file), passage));
    },
    [latest],
  );

  const cite = useCallback(
    async (source: AskSource): Promise<AskOutcome> => {
      const { locale, selectedSentence, projectFiles, mainFile } = latest.current;
      const target = selectedSentence();
      if (!target) return { ok: false, message: askCopy(locale).selectSentence };
      const found = await workBibEntry(source, projectFiles, locale);
      if ("error" in found) return { ok: false, message: found.error };
      const command = preferredCiteCommand(manuscriptSource(projectFiles, mainFile));
      const t = researchCopy(locale).cite;
      if (latest.current.citeWork(target, found.key, command, found.bib) === "stale") {
        return { ok: false, message: t.stale };
      }
      latest.current.showEditor();
      return { ok: true, message: t.proposed };
    },
    [latest],
  );

  const addToBib = useCallback(
    async (source: AskSource): Promise<AskOutcome> => {
      const { locale, projectFiles } = latest.current;
      const t = researchCopy(locale).work;
      const found = await workBibEntry(source, projectFiles, locale);
      if ("error" in found) return { ok: false, message: found.error };
      if (!found.bib) return { ok: true, message: t.duplicate(found.key) };
      if (!latest.current.addBibEntry(found.bib.path, found.bib.entry, found.key)) {
        return { ok: false, message: t.lookupFailed };
      }
      latest.current.showEditor();
      return { ok: true, message: t.proposed };
    },
    [latest],
  );

  const [draft, setDraft] = useState<DraftState | null>(null);
  const draftAbort = useRef<AbortController | null>(null);
  useEffect(() => () => draftAbort.current?.abort(), []);

  const stopDraft = useCallback(() => draftAbort.current?.abort(), []);

  const writeDraft = useCallback(
    async ({ topic, report, sources }: { topic: string; report: string; sources: AskSource[] }) => {
      const { locale, projectId, projectFiles, mainFile, llm } = latest.current;
      if (!projectId || draftAbort.current) return;
      const t = askCopy(locale).draft;
      const settle = (status: DraftState["status"], message: string) =>
        setDraft({ report, status, message });
      if (!projectFiles.some((f) => isBibFile(f.path))) {
        settle("error", researchCopy(locale).work.noBibFile);
        return;
      }
      const abort = new AbortController();
      draftAbort.current = abort;
      settle("loading", t.working);
      try {
        const latexContent = manuscriptSource(projectFiles, mainFile);
        const cited = sources.filter((s) => s.cited).map(({ n, id }) => ({ n, id }));
        const written = await draftRelatedWork(
          {
            sessionId: projectId,
            topic,
            report,
            sources: cited,
            latexContent,
            bibContent: bibSource(projectFiles),
            citeCommand: preferredCiteCommand(latexContent),
            ...llm,
          },
          { locale, signal: abort.signal },
        );
        // Placed in the files as they are now: the author may have kept writing meanwhile.
        const now = latest.current;
        if (now.projectId !== projectId) {
          setDraft(null);
          return;
        }
        const files = now.projectFiles.map((f) => f.path);
        const bibPath = files.find(isBibFile);
        if (!bibPath || !now.proposeRelatedWork(written, files, bibPath)) {
          settle("error", t.noPlace);
          return;
        }
        settle("done", t.proposed(written.skipped.length));
        now.showEditor();
      } catch (err: unknown) {
        if (abort.signal.aborted) settle("stopped", t.stopped);
        else
          settle(
            "error",
            err instanceof ResearchError
              ? researchCopy(locale).errors[err.code]
              : toUserFacingMessage(err, locale),
          );
      } finally {
        draftAbort.current = null;
      }
    },
    [latest],
  );

  return useMemo(
    () => ({
      options: askOptions,
      setOptions: setAskOptions,
      ask: chatLoading ? undefined : askQuestion,
      openPassage,
      stopDraft,
      draft,
      ...(canEdit ? { cite, addToBib, draftRelatedWork: (reply) => void writeDraft(reply) } : {}),
    }),
    [
      askOptions,
      setAskOptions,
      askQuestion,
      openPassage,
      chatLoading,
      canEdit,
      cite,
      addToBib,
      stopDraft,
      draft,
      writeDraft,
    ],
  );
}
