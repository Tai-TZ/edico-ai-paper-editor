import { Link } from "@tanstack/react-router";

import { EdicoWordmark } from "@/components/edico-wordmark";
import { LanguageToggle } from "@/components/language-toggle";
import { useLocale } from "@/components/locale-context";
import { ThemeToggle } from "@/components/theme-toggle";
import { commonCopy } from "@/lib/common-i18n";

export function AppNotFound() {
  const { locale } = useLocale();
  const t = commonCopy(locale).shell.notFound;

  return (
    <div className="flex min-h-[100dvh] flex-col bg-background text-foreground">
      <header className="flex items-center justify-between px-4 py-3 sm:px-6">
        <Link to="/" className="flex min-h-11 items-center text-2xl">
          <EdicoWordmark />
        </Link>
        <div className="flex items-center gap-2">
          <LanguageToggle />
          <ThemeToggle />
        </div>
      </header>
      <main className="flex flex-1 flex-col items-center justify-center px-6 pb-24 text-center">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{t.title}</h1>
        <p className="mt-3 max-w-md text-base leading-relaxed text-muted-foreground">{t.body}</p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Link
            to="/projects"
            className="inline-flex min-h-11 items-center rounded-md bg-primary px-5 text-base font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            {t.projects}
          </Link>
          <Link
            to="/"
            className="inline-flex min-h-11 items-center rounded-md border border-border bg-card px-5 text-base font-medium transition-colors hover:bg-secondary"
          >
            {t.home}
          </Link>
        </div>
      </main>
    </div>
  );
}
