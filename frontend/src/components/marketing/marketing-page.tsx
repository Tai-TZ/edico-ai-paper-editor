import { Link } from "@tanstack/react-router";
import { Check, ExternalLink } from "lucide-react";
import type { ReactNode } from "react";
import { MarketingLayout } from "@/components/marketing/marketing-layout";
import { useLocale } from "@/components/locale-context";
import { useEditorEntryPath } from "@/hooks/use-editor-entry-path";
import { marketingCopy } from "@/lib/marketing-i18n";
import {
  marketingPageContent,
  type MarketingPageSlug,
  type MarketingSection,
} from "@/lib/marketing-pages-i18n";

function SectionBody({ section }: { section: MarketingSection }) {
  return (
    <div className="space-y-4">
      {section.paragraphs?.map((paragraph) => (
        <p key={paragraph} className="max-w-[68ch] text-lg leading-relaxed">
          {paragraph}
        </p>
      ))}
      {section.bullets?.length ? (
        <ul className="space-y-3">
          {section.bullets.map((item) => (
            <li key={item} className="flex max-w-[68ch] items-start gap-3 text-lg leading-relaxed">
              <Check
                aria-hidden
                className="mt-1.5 h-4 w-4 shrink-0 text-primary"
                strokeWidth={2.5}
              />
              {item}
            </li>
          ))}
        </ul>
      ) : null}
      {section.items?.length ? (
        <dl className="grid gap-x-10 gap-y-8 sm:grid-cols-2">
          {section.items.map((item) => (
            <div key={item.title}>
              <dt className="text-lg font-semibold">{item.title}</dt>
              <dd className="mt-1 max-w-[46ch] text-base leading-relaxed text-muted-foreground">
                {item.body}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
      {section.link ? (
        <a
          href={section.link.href}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center gap-1.5 text-base font-medium text-primary underline-offset-4 hover:underline"
        >
          {section.link.label} <ExternalLink aria-hidden className="h-4 w-4" />
        </a>
      ) : null}
    </div>
  );
}

/** Every text page of the public site: a title, a sentence, and sections with their names on the left. */
export function MarketingPage({ slug, figure }: { slug: MarketingPageSlug; figure?: ReactNode }) {
  const { locale } = useLocale();
  const content = marketingPageContent(locale, slug);
  const { hero } = marketingCopy(locale);
  const entryPath = useEditorEntryPath();
  const aboutTheProduct = slug === "features" || slug === "workflow";

  return (
    <MarketingLayout>
      <article className="mx-auto max-w-screen-xl px-4 pt-12 pb-20 sm:px-6 lg:pt-20">
        <h1 className="max-w-[20ch] text-4xl leading-[1.1] font-semibold tracking-tight text-balance sm:text-5xl">
          {content.title}
        </h1>
        <p className="mt-5 max-w-[60ch] text-lg leading-relaxed text-muted-foreground">
          {content.lede}
        </p>
        {figure ? <div className="mt-12 max-w-2xl">{figure}</div> : null}

        <div className="mt-12 lg:mt-16">
          {content.sections.map((section, index) => (
            <section
              key={section.heading ?? index}
              className="grid gap-x-12 gap-y-4 border-t border-border py-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,2.5fr)]"
            >
              {section.heading ? (
                <h2 className="flex items-baseline gap-3 text-2xl leading-tight font-semibold tracking-tight">
                  {content.steps ? (
                    <span className="text-primary tabular-nums">{index + 1}</span>
                  ) : null}
                  {section.heading}
                </h2>
              ) : null}
              <div className={section.heading ? "" : "lg:col-span-2"}>
                <SectionBody section={section} />
              </div>
            </section>
          ))}
        </div>

        {aboutTheProduct ? (
          <Link
            to={entryPath}
            className="inline-flex min-h-12 items-center rounded-md bg-primary px-6 text-base font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            {hero.start}
          </Link>
        ) : null}
      </article>
    </MarketingLayout>
  );
}
