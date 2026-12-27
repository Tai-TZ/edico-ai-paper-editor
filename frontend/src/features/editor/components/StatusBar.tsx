import { memo, useEffect, useState } from "react";
import { useLocale } from "@/components/locale-context";
import { editorCopy } from "@/lib/editor-i18n";
import { toggleLineWrap, useLineWrap } from "@/lib/line-wrap";
import type { ProjectFile } from "@/lib/project-store";
import { withOpenFile } from "../lib/open-file";
import { paperStats } from "../lib/paper-stats";
import { LINE_WRAP_KEYS, formatKeys, isMac } from "@/lib/shortcut-keys";
import type { SaveState } from "../state/useContentSaves";
import { SaveStatus } from "./SaveStatus";
import { SpellingMenu } from "./SpellingMenu";
import type { SpellingStatus } from "@/lib/spelling/messages";

/** Counting waits for a pause in typing. */
const COUNT_AFTER_MS = 400;

export const StatusBar = memo(function StatusBar({
  saveState,
  onSave,
  files,
  mainFile,
  activeFile,
  latex,
  spelling,
  onNextMisspelling,
}: {
  saveState: SaveState;
  onSave: () => void;
  files: ProjectFile[];
  mainFile: string;
  activeFile: string;
  /** Text of the open file. */
  latex: string;
  /** Null where spelling is not checked. */
  spelling: SpellingStatus | null;
  onNextMisspelling: () => void;
}) {
  const { locale } = useLocale();
  const t = editorCopy(locale).statusBar;
  const wrap = useLineWrap();
  const [counts, setCounts] = useState<{ words: number; lines: number } | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const { words } = paperStats(withOpenFile(files, activeFile, latex), mainFile);
      setCounts({ words, lines: latex.split("\n").length });
    }, COUNT_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [files, mainFile, activeFile, latex]);

  return (
    <footer className="flex h-7 shrink-0 items-center justify-between border-t border-border bg-card px-4 text-xs tabular-nums text-muted-foreground">
      <SaveStatus state={saveState} onSave={onSave} />
      <div className="flex items-center gap-4">
        {spelling === null ? null : <SpellingMenu status={spelling} onNext={onNextMisspelling} />}
        <button
          type="button"
          onClick={toggleLineWrap}
          title={`${t.lineWrapHelp(wrap)} (${formatKeys(LINE_WRAP_KEYS, isMac())})`}
          className="rounded-sm px-1 hover:text-foreground"
        >
          {t.lineWrap(wrap)}
        </button>
        {counts ? (
          <>
            <span title={t.linesHelp}>{t.lines(counts.lines)}</span>
            <span title={t.wordsHelp} className="text-foreground">
              {t.words(counts.words)}
            </span>
          </>
        ) : null}
      </div>
    </footer>
  );
});
