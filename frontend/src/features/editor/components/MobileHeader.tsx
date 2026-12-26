import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { ArrowLeft, Compass, FileOutput } from "lucide-react";
import { SHOW_EDITOR_IMPORT } from "@/components/workspace/workspace-layout";
import { useLocale } from "@/components/locale-context";
import { editorCopy } from "@/lib/editor-i18n";
import { editorShellCopy } from "@/lib/editor-shell-i18n";
import { paletteCopy } from "@/lib/palette-i18n";

export function MobileHeader({
  projectName,
  onOpenPalette,
  onUpload,
  onExport,
  exportEnabled = false,
  presence = null,
}: {
  projectName: string;
  onOpenPalette: () => void;
  onUpload: () => void;
  onExport?: () => void;
  exportEnabled?: boolean;
  /** Shared paper: live status and who else is here. */
  presence?: ReactNode;
}) {
  const { locale } = useLocale();
  const t = editorCopy(locale);
  return (
    <header className="flex md:hidden shrink-0 items-center justify-between border-b border-border/40 bg-card px-3 py-2.5">
      <Link
        to="/projects"
        className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-secondary transition"
        aria-label={editorShellCopy(locale).bootError.backToProjects}
      >
        <ArrowLeft className="h-4 w-4" />
      </Link>
      <span className="min-w-0 flex-1 truncate px-2 text-center text-sm font-medium">
        {projectName}
      </span>
      <div className="flex items-center gap-1.5">
        {presence}
        <button
          type="button"
          onClick={onOpenPalette}
          aria-label={paletteCopy(locale).title}
          aria-haspopup="dialog"
          className="editor-export-btn-icon"
        >
          <Compass aria-hidden className="h-4 w-4" />
        </button>
        {onExport ? (
          <button
            type="button"
            onClick={onExport}
            disabled={!exportEnabled}
            className="editor-export-btn-icon md:hidden"
            aria-label={t.toolbar.export}
            title={exportEnabled ? t.toolbar.exportPdf : t.toolbar.compileBeforeExport}
          >
            <FileOutput className="h-4 w-4" />
          </button>
        ) : null}
        {SHOW_EDITOR_IMPORT ? (
          <button
            onClick={onUpload}
            className="rounded-full bg-foreground px-3.5 py-1.5 text-xs font-medium text-background shadow-sm transition hover:opacity-90"
          >
            {t.sidebar.uploadFiles}
          </button>
        ) : (
          <div className="w-9 shrink-0" aria-hidden />
        )}
      </div>
    </header>
  );
}
