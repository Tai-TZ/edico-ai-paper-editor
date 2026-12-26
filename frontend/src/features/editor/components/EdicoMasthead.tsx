import { EdicoWordmark } from "@/components/edico-wordmark";
import { Link } from "@tanstack/react-router";
import { Compass } from "lucide-react";
import { useLocale } from "@/components/locale-context";
import { editorCopy, formatMastheadDate } from "@/lib/editor-i18n";
import { getSession } from "@/lib/auth-store";
import { paletteCopy } from "@/lib/palette-i18n";
import { DefenseMastheadPrefs } from "@/components/defense/defense-masthead-prefs";
import type { ResearcherProfile } from "@/lib/researcher-profile";
import { PALETTE_KEYS, formatKeys, isMac } from "../palette/shortcut";

export function EdicoMasthead({
  className = "",
  integrityStrictness = "standard",
  onOpenPalette,
}: {
  className?: string;
  integrityStrictness?: ResearcherProfile["integrity_strictness"];
  onOpenPalette: () => void;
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

  return (
    <div
      className={`editor-masthead flex shrink-0 items-center justify-between border-b px-4 py-1.5 text-[10px] font-mono-data uppercase tracking-widest ${className}`}
    >
      <div className="flex items-center gap-3">
        <Link to="/" className="hover:text-[color:var(--editorial-accent)] transition-colors">
          <EdicoWordmark />
        </Link>
        <span className="opacity-40">·</span>
        <Link
          to="/projects"
          className="hover:text-[color:var(--editorial-accent)] transition-colors"
        >
          {t.masthead.projects}
        </Link>
        <span className="opacity-40">·</span>
        <Link
          to="/profile"
          className="hover:text-[color:var(--editorial-accent)] transition-colors"
        >
          {t.masthead.profile}
        </Link>
        <span className="hidden xl:inline opacity-40">·</span>
        <span className="hidden xl:inline">{t.masthead.latexWorkspace}</span>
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
        className="flex shrink-0 items-center gap-2 border border-current/35 px-2 py-1 font-sans-ui text-[11px] normal-case tracking-normal transition-colors hover:border-current"
      >
        <Compass aria-hidden className="h-3.5 w-3.5" strokeWidth={1.5} />
        <span className="hidden lg:inline">{findTool}</span>
        <kbd className="hidden font-sans-ui opacity-70 xl:inline">{paletteKeys}</kbd>
      </button>
      <div className="flex items-center gap-3">
        {user && (
          <>
            <span className="hidden sm:inline opacity-80 normal-case tracking-normal font-sans-ui text-[11px]">
              {user.name}
            </span>
            <span className="opacity-40">·</span>
          </>
        )}
        <span className="hidden xl:inline opacity-70">{formatMastheadDate(locale)}</span>
        <span className="hidden xl:inline opacity-40">·</span>
        <span className="text-[color:var(--editorial-accent)]">
          {t.masthead.integrityGuard} · {integrityLabel}
        </span>
        <DefenseMastheadPrefs />
      </div>
    </div>
  );
}
