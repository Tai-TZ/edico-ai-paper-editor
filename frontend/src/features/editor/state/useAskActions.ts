import { useCallback, useMemo } from "react";

import type { AskContextValue, AskOutcome } from "@/components/ask-context";
import type { CiteWorkHandler } from "@/components/editor/research-cite-section";
import type { AskOptions, AskSource } from "@/lib/ask";
import { askCopy } from "@/lib/ask-i18n";
import { preferredCiteCommand, type CiteTarget } from "@/lib/cite-insert";
import type { UiLanguage } from "@/lib/locale-store";
import type { ProjectFile } from "@/lib/project-store";
import { manuscriptSource } from "@/lib/research";
import { researchCopy } from "@/lib/research-i18n";
import { useLatestRef } from "@/lib/use-latest-ref";
import { workBibEntry } from "@/lib/work-bib-entry";

type UseAskActionsOptions = {
  locale: UiLanguage;
  canEdit: boolean;
  chatLoading: boolean;
  projectFiles: ProjectFile[];
  mainFile: string;
  askOptions: AskOptions;
  setAskOptions: (options: AskOptions) => void;
  askQuestion: (question: string) => void;
  /** The sentence selected in the open .tex file, or null. */
  selectedSentence: () => CiteTarget | null;
  citeWork: CiteWorkHandler;
  addBibEntry: (path: string, entry: string, key: string) => boolean;
  /** Brings the proposed diff into view (the chat covers it on phones). */
  onProposed: () => void;
};

/** What the sources and follow-up questions of an `/ask` reply do in this project. */
export function useAskActions(options: UseAskActionsOptions): AskContextValue {
  const { askOptions, setAskOptions, askQuestion, canEdit, chatLoading } = options;
  // Read when a button is pressed, so typing in the editor does not re-render every reply.
  const latest = useLatestRef(options);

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
      latest.current.onProposed();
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
      latest.current.onProposed();
      return { ok: true, message: t.proposed };
    },
    [latest],
  );

  return useMemo(
    () => ({
      options: askOptions,
      setOptions: setAskOptions,
      ask: chatLoading ? undefined : askQuestion,
      ...(canEdit ? { cite, addToBib } : {}),
    }),
    [askOptions, setAskOptions, askQuestion, chatLoading, canEdit, cite, addToBib],
  );
}
