import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import {
  ChevronLeft,
  Compass,
  FileOutput,
  GraduationCap,
  Share2,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { DefenseMastheadPrefs } from "@/components/defense/defense-masthead-prefs";
import { EdicoWordmark } from "@/components/edico-wordmark";
import { EditableProjectName } from "@/components/editable-project-name";
import { useLocale } from "@/components/locale-context";
import { getSession } from "@/lib/auth-store";
import { editorCopy } from "@/lib/editor-i18n";
import { paletteCopy } from "@/lib/palette-i18n";
import type { ResearcherProfile } from "@/lib/researcher-profile";
import { PALETTE_KEYS, formatKeys, isMac } from "../palette/shortcut";

/** What belongs to the whole paper: its name, who is here, scoring, sharing, rehearsing. */
export function EdicoMasthead({
  className = "",
  projectName,
  onRenameProject,
  integrityStrictness = "standard",
  onOpenPalette,
  onScore,
  scoreEnabled = false,
  onShare,
  shareEnabled = false,
  onDefense,
  presence = null,
}: {
  className?: string;
  projectName: string;
  onRenameProject: (name: string) => void | Promise<void>;
  integrityStrictness?: ResearcherProfile["integrity_strictness"];
  onOpenPalette: () => void;
  onScore: () => void;
  /** Scoring reads the compiled PDF. */
  scoreEnabled?: boolean;
  onShare: () => void;
  /** A public link exists. */
  shareEnabled?: boolean;
  /** Left out until the paper is saved on the server. */
  onDefense?: () => void;
  presence?: ReactNode;
}) {
  const user = getSession();
  const { locale } = useLocale();
  const t = editorCopy(locale);
  const findTool = paletteCopy(locale).title;
  const paletteKeys = formatKeys(PALETTE_KEYS, isMac());
  const integrityLabel =
    integrityStrictness === "strict"
      ? t.masthead.integrityStrict
      : integrityStrictness === "relaxed"
        ? t.masthead.integrityRelaxed
        : t.masthead.integrityOn;
  const integrity = `${t.masthead.integrityGuard}: ${integrityLabel}`;

  return (
    <header className={`editor-masthead ${className}`}>
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <Link to="/" className="editor-masthead-brand">
          <EdicoWordmark />
        </Link>
        <Link to="/projects" className="editor-masthead-btn" title={t.masthead.projects}>
          <ChevronLeft aria-hidden className="-ml-1 h-4 w-4" />
          <span>{t.masthead.projects}</span>
        </Link>
        <span aria-hidden className="h-4 w-px shrink-0 bg-border" />
        <EditableProjectName
          name={projectName}
          onRename={onRenameProject}
          showFolderIcon={false}
          className="editor-masthead-name"
        />
      </div>

      <button
        type="button"
        onClick={onOpenPalette}
        // The focus, and with it the selected text, stays in the paper.
        onMouseDown={(event) => event.preventDefault()}
        aria-label={findTool}
        aria-haspopup="dialog"
        aria-keyshortcuts="Alt+/"
        title={`${findTool} (${paletteKeys})`}
        className="editor-masthead-find"
      >
        <Compass aria-hidden className="h-4 w-4" strokeWidth={1.75} />
        <span className="hidden lg:inline">{findTool}</span>
        <kbd className="hidden xl:inline">{paletteKeys}</kbd>
      </button>

      <div className="flex min-w-0 flex-1 items-center justify-end gap-1">
        {presence}
        <button
          type="button"
          onClick={onScore}
          disabled={!scoreEnabled}
          className="editor-masthead-btn"
          aria-label={t.toolbar.score}
          title={scoreEnabled ? t.toolbar.score : t.toolbar.compileBeforeExport}
        >
          <FileOutput aria-hidden className="h-4 w-4" strokeWidth={1.75} />
          <span className="hidden xl:inline">{t.toolbar.score}</span>
        </button>
        {onDefense ? (
          <button
            type="button"
            onClick={onDefense}
            className="editor-masthead-btn"
            aria-label={t.toolbar.defense}
            title={t.toolbar.defense}
          >
            <GraduationCap aria-hidden className="h-4 w-4" strokeWidth={1.75} />
            <span className="hidden xl:inline">{t.toolbar.defense}</span>
          </button>
        ) : null}
        <button
          type="button"
          onClick={onShare}
          className={`editor-masthead-btn${shareEnabled ? " is-on" : ""}`}
          aria-label={t.toolbar.share}
          title={t.toolbar.share}
        >
          <Share2 aria-hidden className="h-4 w-4" strokeWidth={1.75} />
          <span className="hidden xl:inline">{t.toolbar.share}</span>
        </button>
        <span aria-hidden className="mx-1 h-4 w-px shrink-0 bg-border" />
        <span className="editor-masthead-guard" role="img" aria-label={integrity} title={integrity}>
          <ShieldCheck aria-hidden className="h-4 w-4" strokeWidth={1.75} />
        </span>
        {user ? (
          <Link
            to="/profile"
            className="editor-masthead-btn"
            aria-label={`${t.masthead.profile}: ${user.name}`}
            title={`${t.masthead.profile}: ${user.name}`}
          >
            <UserRound aria-hidden className="h-4 w-4" strokeWidth={1.75} />
          </Link>
        ) : null}
        <DefenseMastheadPrefs />
      </div>
    </header>
  );
}
