import { Link } from "@tanstack/react-router";

import { useLocale } from "@/components/locale-context";
import { MarketingLayout } from "@/components/marketing/marketing-layout";
import { ROLES, SOURCES } from "@/lib/first-paper";
import { firstPaperCopy } from "@/lib/first-paper-i18n";
import { AnatomySection } from "./anatomy-section";
import { ChoiceGroup } from "./choice-group";
import { PlanSection } from "./plan-section";
import { ReviewSection } from "./review-section";
import { GuideChapter } from "./section";
import { SourceLink } from "./source-link";
import { StepsSection } from "./steps-section";
import { TrustSection } from "./trust-section";
import { useGuideProgress } from "./use-guide-progress";
import { VenuesSection } from "./venues-section";

const CHAPTERS = ["steps", "plan", "paper", "venues", "review", "trust", "words"] as const;

export function FirstPaperPage() {
  const { locale } = useLocale();
  const t = firstPaperCopy(locale);
  const { role, done, loaded, setRole, toggleStep } = useGuideProgress();

  return (
    <MarketingLayout>
      <article className="mx-auto max-w-screen-xl px-4">
        <header className="grid gap-10 py-12 lg:grid-cols-[minmax(0,8fr)_minmax(0,4fr)] lg:gap-14 lg:py-16">
          <div>
            <h1 className="marketing-page-title font-serif-display text-4xl font-black leading-[1.05] tracking-tight text-balance lg:text-6xl">
              {t.title}
            </h1>
            <p className="mt-6 max-w-2xl font-body text-lg leading-relaxed text-muted-foreground">
              {t.lede}
            </p>
            <ChoiceGroup
              className="mt-8"
              label={t.roleLabel}
              options={ROLES.map((value) => ({ value, label: t.roles[value] }))}
              value={role}
              onChange={setRole}
            />
          </div>
          <nav aria-label={t.jump.label} className="self-end">
            <p className="font-sans-ui text-sm font-semibold">{t.jump.label}</p>
            <ul className="mt-2 divide-y divide-foreground/15 border-y border-foreground/15">
              {CHAPTERS.map((id) => (
                <li key={id}>
                  <a
                    href={`#${id}`}
                    className="flex min-h-11 items-center font-body text-lg underline-offset-4 hover:text-[color:var(--editorial-accent)] hover:underline"
                  >
                    {t.jump[id]}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </header>

        <StepsSection role={role} done={done} loaded={loaded} onToggle={toggleStep} />
        <PlanSection done={done} onToggle={toggleStep} />
        <AnatomySection />
        <VenuesSection />
        <ReviewSection />
        <TrustSection />

        <section
          aria-labelledby="rules-title"
          className="border-t border-foreground py-14 lg:py-20"
        >
          <h2
            id="rules-title"
            className="font-serif-display text-3xl font-black leading-tight tracking-tight lg:text-[2.75rem]"
          >
            {t.rulesTitle}
          </h2>
          <ul className="mt-8 grid gap-8 lg:grid-cols-3 lg:gap-10">
            {t.rules.map((rule) => (
              <li key={rule.name} className="border-t-4 border-foreground pt-4">
                <h3 className="font-serif-display text-xl font-black leading-tight">{rule.name}</h3>
                <p className="mt-2 font-body leading-relaxed">{rule.body}</p>
                <SourceLink ids={[rule.source]} />
              </li>
            ))}
          </ul>
        </section>

        <GuideChapter id="words" title={t.wordsTitle} lede={t.wordsLede}>
          <dl className="mt-8 gap-x-14 md:columns-2">
            {t.words.map(({ term, meaning }) => (
              <div key={term} className="break-inside-avoid border-t border-foreground/20 py-3">
                <dt className="font-serif-display text-lg font-black">{term}</dt>
                <dd className="font-body leading-relaxed">{meaning}</dd>
              </div>
            ))}
          </dl>
        </GuideChapter>

        <section className="border-t-4 border-foreground py-14">
          <h2 className="font-serif-display text-3xl font-black tracking-tight">{t.ctaTitle}</h2>
          <p className="mt-2 font-body text-lg text-muted-foreground">{t.ctaBody}</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              to="/templates"
              className="inline-flex min-h-11 items-center border border-foreground bg-foreground px-5 font-sans-ui text-sm text-background transition-colors hover:bg-[color:var(--editorial-accent)]"
            >
              {t.ctaTemplates}
            </Link>
            <Link
              to="/projects"
              className="inline-flex min-h-11 items-center border border-foreground px-5 font-sans-ui text-sm transition-colors hover:bg-foreground/5"
            >
              {t.ctaProjects}
            </Link>
          </div>
        </section>

        <section className="border-t border-foreground/20 py-10 font-sans-ui text-sm">
          <h2 className="font-semibold">{t.sourcesTitle}</h2>
          <p className="mt-1 text-muted-foreground">{t.sourcesNote}</p>
          <ul className="mt-3 gap-x-10 sm:columns-2 lg:columns-3">
            {SOURCES.map((source) => (
              <li key={source.id} className="break-inside-avoid py-1">
                <a
                  href={source.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-muted-foreground underline underline-offset-4 hover:text-foreground"
                >
                  {t.sources[source.id]}
                </a>
              </li>
            ))}
          </ul>
        </section>
      </article>
    </MarketingLayout>
  );
}
