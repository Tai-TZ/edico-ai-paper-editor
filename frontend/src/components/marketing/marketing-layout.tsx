import { Link, useRouterState } from "@tanstack/react-router";
import { UserRound } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { LanguageToggle } from "@/components/language-toggle";
import { useLocale } from "@/components/locale-context";
import { ThemeToggle } from "@/components/theme-toggle";
import { commonCopy } from "@/lib/common-i18n";
import { getSession, type AuthUser } from "@/lib/auth-store";
import { EdicoWordmark } from "@/components/edico-wordmark";
import { useEditorEntryPath } from "@/hooks/use-editor-entry-path";

function MarketingMasthead() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { locale } = useLocale();
  const t = useMemo(() => commonCopy(locale), [locale]);
  // The server does not know who is signed in, so the name waits for the browser.
  const [user, setUser] = useState<AuthUser | null>(null);

  useEffect(() => {
    setUser(getSession());
  }, [pathname]);

  const entryPath = useEditorEntryPath();
  const editorPath = user ? "/projects" : entryPath;
  const links = (
    [
      { label: t.nav.features, to: "/features" },
      { label: t.nav.workflow, to: "/workflow" },
      { label: t.nav.templates, to: "/templates" },
      { label: t.nav.firstPaper, to: "/first-paper" },
      { label: t.nav.pricing, to: "/pricing" },
    ] as const
  ).map(({ label, to }) => (
    <Link
      key={to}
      to={to}
      aria-current={pathname === to ? "page" : undefined}
      className="marketing-nav-link"
    >
      {label}
    </Link>
  ));

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-card">
      <div className="mx-auto max-w-screen-xl px-4 sm:px-6">
        <div className="flex h-16 items-center gap-3 sm:gap-6">
          <Link to="/" className="text-2xl">
            <EdicoWordmark />
          </Link>
          <nav className="hidden items-center lg:flex">{links}</nav>
          <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
            <LanguageToggle />
            <ThemeToggle />
            <Link
              to={user ? "/projects" : "/signin"}
              title={user?.email}
              aria-label={user?.name ?? t.masthead.signIn}
              className="inline-flex h-10 max-w-[12rem] items-center gap-2 rounded-md px-3 text-sm font-medium transition-colors hover:bg-secondary"
            >
              <UserRound aria-hidden className="h-4 w-4 shrink-0" strokeWidth={1.75} />
              <span className="hidden truncate md:inline">{user?.name ?? t.masthead.signIn}</span>
            </Link>
            <Link
              to={editorPath}
              className="hidden h-10 items-center rounded-md bg-primary px-4 text-sm sm:inline-flex font-medium whitespace-nowrap text-primary-foreground transition-colors hover:bg-primary/90"
            >
              {t.masthead.openEditor}
            </Link>
          </div>
        </div>
        {/* Beside the logo and the buttons there is no room for the links: their own row, that slides. */}
        <nav className="marketing-nav-row lg:hidden">{links}</nav>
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
      heading: f.sections.product,
      links: [
        { label: f.links.features, to: "/features" },
        { label: f.links.workflow, to: "/workflow" },
        { label: f.links.templates, to: "/templates" },
        { label: f.links.integrity, to: "/integrity" },
      ],
    },
    {
      heading: f.sections.writing,
      links: [
        { label: f.links.openEditor, to: "/projects" },
        { label: f.links.templates, to: "/templates" },
        { label: t.nav.firstPaper, to: "/first-paper" },
        { label: f.links.latexGuide, to: "/latex-guide" },
      ],
    },
    {
      heading: f.sections.about,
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
    <footer className="border-t border-border bg-card">
      <div className="mx-auto grid max-w-screen-xl grid-cols-2 gap-x-6 gap-y-10 px-4 py-12 sm:px-6 md:grid-cols-6">
        <div className="col-span-2">
          <Link to="/" className="text-2xl">
            <EdicoWordmark />
          </Link>
          <p className="mt-3 max-w-[32ch] text-sm leading-relaxed text-muted-foreground">
            {f.tagline}
          </p>
        </div>
        {footerSections.map((section) => (
          <div key={section.heading}>
            <p className="text-sm font-semibold">{section.heading}</p>
            <ul className="mt-2 text-sm">
              {section.links.map((link) => (
                <li key={link.label}>
                  <Link
                    to={link.to}
                    className="inline-flex min-h-9 items-center text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="mx-auto flex max-w-screen-xl flex-wrap justify-between gap-x-6 gap-y-1 px-4 pb-8 text-sm text-muted-foreground sm:px-6">
        <span suppressHydrationWarning>© {new Date().getFullYear()} Edico</span>
        <span>
          {f.credit}{" "}
          <a
            href="https://github.com/Tai-TZ"
            target="_blank"
            rel="noopener noreferrer"
            className="text-foreground underline-offset-4 hover:underline"
          >
            {"Tai Thanh Nguyen"}
          </a>
        </span>
      </div>
    </footer>
  );
}

export function MarketingLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <MarketingMasthead />
      <main className="marketing-main">{children}</main>
      <MarketingColophon />
    </div>
  );
}
