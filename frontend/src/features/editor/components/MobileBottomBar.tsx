import { ChevronUp, FileText, MoreHorizontal, Search, Undo2 } from "lucide-react";
import { useLocale } from "@/components/locale-context";
import { controlsCopy } from "@/lib/controls-i18n";
import { projectSearchCopy } from "@/lib/project-search-i18n";
import { dicoAvatar } from "@/lib/dico-avatar";
import { editorCopy } from "@/lib/editor-i18n";
import type { SaveState } from "../state/useContentSaves";
import { SaveStatus } from "./SaveStatus";

export function MobileBottomBar({
  activeFile,
  onOpenChat,
  onOpenFiles,
  onOpenTools,
  onOpenSearch,
  onUndo,
  canUndo = false,
  isDirty = false,
  saveState,
  onSave,
}: {
  activeFile: string;
  onOpenChat: () => void;
  onOpenFiles: () => void;
  onOpenTools: () => void;
  onOpenSearch: () => void;
  /** Left out where the text is not on screen, or may not be changed. */
  onUndo?: () => void;
  canUndo?: boolean;
  isDirty?: boolean;
  saveState: SaveState;
  onSave: () => void;
}) {
  const { locale } = useLocale();
  const t = editorCopy(locale);
  return (
    <div className="flex md:hidden shrink-0 flex-col gap-2 border-t border-border/50 bg-card/95 px-3 py-2.5 backdrop-blur-sm safe-area-pb">
      {saveState === "saved" || saveState === "saving" ? null : (
        <p className="text-xs">
          <SaveStatus state={saveState} onSave={onSave} />
        </p>
      )}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onOpenFiles}
          className="flex min-w-0 items-center gap-2 rounded-xl bg-secondary/70 px-3 py-2 text-sm font-medium transition hover:bg-secondary"
        >
          <FileText className="h-4 w-4 shrink-0 text-primary" />
          <span className="min-w-0 max-w-[8rem] truncate">{activeFile}</span>
          {isDirty && <span className="file-dirty-mark">*</span>}
          <ChevronUp className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        </button>
        <div className="flex shrink-0 items-center gap-2">
          {onUndo ? (
            <button
              type="button"
              // The text keeps the focus, so the keyboard of the phone stays open.
              onMouseDown={(event) => event.preventDefault()}
              onClick={onUndo}
              disabled={!canUndo}
              aria-label={controlsCopy(locale).undo}
              className="flex h-10 w-10 items-center justify-center rounded-full border border-border/50 bg-card text-muted-foreground shadow-sm transition hover:bg-secondary disabled:opacity-40"
            >
              <Undo2 className="h-4 w-4" />
            </button>
          ) : null}
          <button
            type="button"
            onClick={onOpenSearch}
            aria-label={projectSearchCopy(locale).title}
            className="flex h-10 w-10 items-center justify-center rounded-full border border-border/50 bg-card text-muted-foreground shadow-sm transition hover:bg-secondary"
          >
            <Search className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onOpenTools}
            aria-label={t.toolbar.tools}
            className="flex h-10 w-10 items-center justify-center rounded-full border border-border/50 bg-card text-muted-foreground shadow-sm transition hover:bg-secondary"
          >
            <MoreHorizontal className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onOpenChat}
            className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-full bg-primary text-primary-foreground shadow-sm transition hover:bg-primary/90"
          >
            <img
              src={dicoAvatar}
              alt={t.chatDock.openChat}
              className="h-full w-full object-cover"
            />
          </button>
        </div>
      </div>
    </div>
  );
}
