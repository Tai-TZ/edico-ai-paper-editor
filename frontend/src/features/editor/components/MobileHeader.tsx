import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { ArrowLeft, Compass, FileOutput, FileUp } from "lucide-react";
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
    <header className="flex md:hidden shrink-0 items-center justify-between border-b border-border bg-card px-2 py-1.5">
      <Link
        to="/projects"
        className="flex h-11 w-11 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary"
        aria-label={editorShellCopy(locale).bootError.backToProjects}
      >
        <ArrowLeft className="h-4 w-4" />
      </Link>
      <span className="min-w-0 flex-1 truncate px-1 text-base font-medium">{projectName}</span>
      <div className="flex items-center">
        {presence}
        <button
          type="button"
          onClick={onOpenPalette}
          aria-label={paletteCopy(locale).title}
          aria-haspopup="dialog"
          className="flex h-11 w-11 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary"
        >
          <Compass aria-hidden className="h-4 w-4" />
        </button>
        {onExport ? (
          <button
            type="button"
            onClick={onExport}
            disabled={!exportEnabled}
            className="flex h-11 w-11 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary disabled:opacity-40"
            aria-label={t.toolbar.export}
            title={exportEnabled ? t.toolbar.exportPdf : t.toolbar.compileBeforeExport}
          >
            <FileOutput className="h-4 w-4" />
          </button>
        ) : null}
        {SHOW_EDITOR_IMPORT ? (
          <button
            type="button"
            onClick={onUpload}
            aria-label={t.sidebar.uploadFiles}
            title={t.sidebar.uploadFiles}
            className="flex h-11 w-11 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary"
          >
            <FileUp aria-hidden className="h-4 w-4" />
          </button>
        ) : null}
      </div>
    </header>
  );
}
