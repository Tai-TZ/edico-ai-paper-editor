import { memo, useEffect, useState } from "react";
import { useLocale } from "@/components/locale-context";
import { editorCopy } from "@/lib/editor-i18n";
import type { ProjectFile } from "@/lib/project-store";
import { withOpenFile } from "../lib/open-file";
import { paperStats } from "../lib/paper-stats";
import type { SaveState } from "../state/useContentSaves";
import { SaveStatus } from "./SaveStatus";

/** Counting waits for a pause in typing. */
const COUNT_AFTER_MS = 400;

export const StatusBar = memo(function StatusBar({
  saveState,
  onSave,
  files,
  mainFile,
  activeFile,
  latex,
  className = "",
}: {
  saveState: SaveState;
  onSave: () => void;
  files: ProjectFile[];
  mainFile: string;
  activeFile: string;
  /** Text of the open file. */
  latex: string;
  className?: string;
}) {
  const { locale } = useLocale();
  const t = editorCopy(locale).statusBar;
  const [counts, setCounts] = useState<{ words: number; lines: number } | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const { words } = paperStats(withOpenFile(files, activeFile, latex), mainFile);
      setCounts({ words, lines: latex.split("\n").length });
    }, COUNT_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [files, mainFile, activeFile, latex]);

  return (
    <footer
      className={`flex h-7 shrink-0 items-center justify-between border-t border-border bg-card px-4 font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground ${className}`}
    >
      <SaveStatus state={saveState} onSave={onSave} />
      {counts ? (
        <div className="flex items-center gap-4">
          <span title={t.linesHelp}>{t.lines(counts.lines)}</span>
          <span title={t.wordsHelp} className="text-foreground">
            {t.words(counts.words)}
          </span>
        </div>
      ) : null}
    </footer>
  );
});
