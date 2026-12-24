import { Link, useHydrated, useRouterState } from "@tanstack/react-router";
import { ArrowRight, User } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { LanguageToggle } from "@/components/language-toggle";
import { useLocale } from "@/components/locale-context";
import { ThemeToggle } from "@/components/theme-toggle";
import { commonCopy } from "@/lib/common-i18n";
import { getSession, type AuthUser } from "@/lib/auth-store";
import { EdicoWordmark } from "@/components/edico-wordmark";
import { useEditorEntryPath } from "@/hooks/use-editor-entry-path";
import { controlsCopy } from "@/lib/controls-i18n";

function navLinkClass(active: boolean) {
  return active
    ? "text-[color:var(--editorial-accent)]"
    : "text-foreground hover:text-[color:var(--editorial-accent)]";
}

function MarketingTicker() {
  const { locale } = useLocale();
  const t = useMemo(() => commonCopy(locale), [locale]);
  const items = t.ticker;

  return (
    <div className="marketing-ticker bg-foreground text-background border-y border-foreground overflow-hidden">
      <div className="marketing-ticker-track flex whitespace-nowrap animate-[ticker_40s_linear_infinite] py-2 font-mono-data uppercase text-xs tracking-widest">
        {[...items, ...items, ...items].map((item, i) => (
          <span key={i} className="px-6 flex items-center gap-6">
            <span className="inline-block w-1.5 h-1.5 bg-[color:var(--editorial-accent)]" />
            {item}
          </span>
        ))}
      </div>
      <style>{`@keyframes ticker { from { transform: translateX(0) } to { transform: translateX(-33.333%) } }`}</style>
    </div>
  );
}

function MarketingMobilePrefsDock() {
  const { locale } = useLocale();
  return (
    <div
      className="marketing-mobile-prefs-dock sm:hidden"
      role="group"
      aria-label={controlsCopy(locale).preferences}
    >
      <LanguageToggle compact className="marketing-mobile-prefs-lang masthead-language-toggle" />
      <ThemeToggle compact className="marketing-mobile-prefs-theme masthead-theme-toggle" />
    </div>
  );
}

function MarketingMasthead() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { locale } = useLocale();
  const t = useMemo(() => commonCopy(locale), [locale]);
  // The server knows neither who is signed in nor the reader's date, so both wait for hydration.
  const hydrated = useHydrated();
  const [user, setUser] = useState<AuthUser | null>(() => (hydrated ? getSession() : null));

  const today = useMemo(
    () =>
      hydrated
        ? new Date().toLocaleDateString(locale === "vi" ? "vi-VN" : "en-US", {
            weekday: "long",
            year: "numeric",
            month: "long",
            day: "numeric",
          })
        : null,
    [hydrated, locale],
  );

  useEffect(() => {
    setUser(getSession());
  }, [pathname]);

  const entryPath = useEditorEntryPath();
  const editorPath = user ? "/projects" : entryPath;
  const navLinks = [
    { label: t.nav.features, to: "/features" },
    { label: t.nav.workflow, to: "/workflow" },
    { label: t.nav.templates, to: "/templates" },
    { label: t.nav.firstPaper, to: "/first-paper" },
    { label: t.nav.pricing, to: "/pricing" },
  ] as const;
  const links = navLinks.map(({ label, to }) => (
    <Link key={to} to={to} className={navLinkClass(pathname === to)}>
      {label}
    </Link>
  ));

  return (
    <header className="marketing-masthead border-b-4 border-foreground bg-background sticky top-0 z-40">
      <div className="marketing-masthead-inner max-w-screen-xl mx-auto px-4">
        <div className="marketing-masthead-meta flex items-center justify-between gap-2 border-b border-foreground/30 py-1.5 sm:py-2 text-[10px] sm:text-[11px] font-mono-data uppercase tracking-widest min-w-0">
          <span className="marketing-masthead-vol shrink-0">{t.masthead.vol}</span>
          <span className="hidden sm:inline">
            {today ? `${today} · ` : null}
            {t.masthead.internationalEdition}
          </span>
          <div className="marketing-masthead-meta-end ml-auto flex min-w-0 items-center justify-end gap-1.5 sm:gap-2">
            {user ? (
              <span className="marketing-masthead-session inline-flex min-w-0 items-center gap-1">
                <span className="marketing-masthead-signed-in-label hidden sm:inline">
                  {t.masthead.signedIn}
                </span>
                <Link
                  to="/projects"
                  title={user.email}
                  className="truncate max-w-[9rem] sm:max-w-none hover:text-[color:var(--editorial-accent)] transition-colors"
                >
                  {user.name}
                </Link>
                <User className="h-3 w-3 shrink-0" strokeWidth={1.5} aria-hidden />
              </span>
            ) : (
              <span className="marketing-masthead-guest hidden sm:inline truncate">
                {t.masthead.guestSignIn}
              </span>
            )}
          </div>
        </div>
        <div className="marketing-masthead-main flex items-center justify-between gap-3 py-3 sm:gap-4 sm:py-5">
          <Link
            to="/"
            className="marketing-masthead-brand font-serif-display text-[1.65rem] sm:text-3xl md:text-5xl font-black leading-none tracking-tight min-w-0"
          >
            <EdicoWordmark />
          </Link>
          <nav className="hidden items-center gap-4 whitespace-nowrap font-sans-ui text-xs uppercase tracking-widest lg:flex xl:gap-8">
            {links}
          </nav>
          <div className="marketing-masthead-actions flex shrink-0 items-center gap-2 sm:gap-3">
            <div className="marketing-masthead-prefs-desktop hidden sm:flex items-center gap-2">
              <LanguageToggle compact className="masthead-language-toggle shrink-0" />
              <ThemeToggle compact className="masthead-theme-toggle shrink-0" />
            </div>
            <Link
              to={editorPath}
              className="marketing-masthead-cta inline-flex shrink-0 items-center justify-center gap-1.5 border border-foreground bg-foreground text-background px-2.5 py-2 sm:gap-2 sm:px-4 font-sans-ui uppercase text-[10px] sm:text-xs tracking-widest hover:bg-background hover:text-foreground transition-colors min-h-[2.5rem] sm:min-h-[44px] whitespace-nowrap"
              title={t.masthead.openEditor}
            >
              <span className="marketing-masthead-cta-label">{t.masthead.openEditor}</span>
              <ArrowRight className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" strokeWidth={1.5} />
            </Link>
          </div>
        </div>
        {/* Tablets: the links do not fit beside the logo and the buttons. */}
        <nav className="hidden justify-between border-t border-foreground/30 py-3 font-sans-ui text-xs uppercase tracking-widest md:flex lg:hidden">
          {links}
        </nav>
      </div>
    </header>
  );
}

function MarketingColophon() {
  const { locale } = useLocale();
  const t = useMemo(() => commonCopy(locale), [locale]);
  const f = t.footer;

  const footerSections = [
    {
      heading: f.sections.desk,
      links: [
        { label: f.links.features, to: "/features" },
        { label: f.links.workflow, to: "/workflow" },
        { label: f.links.templates, to: "/templates" },
        { label: f.links.integrity, to: "/integrity" },
      ],
    },
    {
      heading: f.sections.authors,
      links: [
        { label: f.links.openEditor, to: "/projects" },
        { label: f.links.templates, to: "/templates" },
        { label: t.nav.firstPaper, to: "/first-paper" },
        { label: f.links.latexGuide, to: "/latex-guide" },
      ],
    },
    {
      heading: f.sections.bureau,
      links: [
        { label: f.links.about, to: "/about" },
        { label: f.links.contact, to: "/contact" },
      ],
    },
    {
      heading: f.sections.legal,
      links: [
        { label: f.links.terms, to: "/terms" },
        { label: f.links.privacy, to: "/privacy" },
        { label: f.links.ethics, to: "/ethics" },
        { label: f.links.dataUse, to: "/data-use" },
      ],
    },
  ];

  return (
    <footer className="bg-background border-t border-foreground">
      <div className="max-w-screen-xl mx-auto px-4 py-12 grid grid-cols-2 md:grid-cols-6 gap-8">
        <div className="col-span-2">
          <Link
            to="/"
            className="font-serif-display text-3xl font-black tracking-tight hover:opacity-80"
          >
            <EdicoWordmark />
          </Link>
          <p className="mt-2 font-body italic text-sm">{f.tagline}</p>
          <p
            className="mt-4 font-mono-data text-[10px] uppercase tracking-widest text-muted-foreground"
            suppressHydrationWarning
          >
            {f.edition} {new Date().getFullYear()}
          </p>
        </div>
        {footerSections.map((section) => (
          <div key={section.heading}>
            <div className="font-mono-data text-xs uppercase tracking-widest border-b border-foreground pb-2">
              {section.heading}
            </div>
            <ul className="mt-3 space-y-2 font-body text-sm">
              {section.links.map((link) => (
                <li key={link.label}>
                  <Link
                    to={link.to}
                    className="hover:text-[color:var(--editorial-accent)] hover:underline underline-offset-4"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-foreground">
        <div className="max-w-screen-xl mx-auto px-4 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 font-mono-data text-[10px] uppercase tracking-widest">
          <span suppressHydrationWarning>
            © {new Date().getFullYear()} {f.copyright}
          </span>
          <span className="text-muted-foreground">
            {f.credit}{" "}
            <a
              href="https://github.com/Tai-TZ"
              target="_blank"
              rel="noopener noreferrer"
              className="text-foreground hover:text-[color:var(--editorial-accent)] hover:underline underline-offset-4"
            >
              {"Tai Thanh Nguyen"}
            </a>
          </span>
          <span>{f.motto}</span>
        </div>
      </div>
    </footer>
  );
}

type MarketingLayoutProps = {
  children: ReactNode;
  showTicker?: boolean;
};

export function MarketingLayout({ children, showTicker = false }: MarketingLayoutProps) {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <MarketingMasthead />
      <MarketingMobilePrefsDock />
      {showTicker ? <MarketingTicker /> : null}
      <main className="marketing-main">{children}</main>
      <MarketingColophon />
    </div>
  );
}
