import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowRight,
  BookOpenText,
  ClipboardCheck,
  GraduationCap,
  Languages,
  Quote,
  Waypoints,
  type LucideIcon,
} from "lucide-react";
import { MarketingLayout } from "@/components/marketing/marketing-layout";
import { SamplePaper } from "@/components/marketing/sample-paper";
import { useLocale } from "@/components/locale-context";
import { useEditorEntryPath } from "@/hooks/use-editor-entry-path";
import { commonCopy } from "@/lib/common-i18n";
import { marketingCopy, type MarketingFeatureId } from "@/lib/marketing-i18n";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Edico: LaTeX editor with an AI assistant for research papers" },
      {
        name: "description",
        content:
          "Write a research paper in LaTeX with an AI assistant: clearer wording, a sound argument, checked references. You accept or refuse every change.",
      },
      { property: "og:title", content: "Edico: from draft to submission" },
      {
        property: "og:description",
        content: "AI is the editor. You are the author.",
      },
    ],
  }),
  component: Index,
});

const FEATURE_ICONS: Record<MarketingFeatureId, LucideIcon> = {
  wording: Languages,
  logic: Waypoints,
  citations: Quote,
  literature: BookOpenText,
  defense: GraduationCap,
  submission: ClipboardCheck,
};

const PRIMARY =
  "inline-flex min-h-12 items-center justify-center rounded-md bg-primary px-6 text-base font-medium text-primary-foreground transition-colors hover:bg-primary/90";
const TEXT_LINK =
  "inline-flex min-h-11 items-center gap-1.5 text-base font-medium text-primary underline-offset-4 hover:underline";

function Hero() {
  const { locale } = useLocale();
  const t = marketingCopy(locale).hero;
  const entryPath = useEditorEntryPath();

  return (
    <section className="mx-auto grid max-w-screen-xl gap-12 px-4 pt-10 pb-16 sm:px-6 sm:pt-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-16 lg:pb-24">
      <div className="lg:pt-6">
        <h1 className="max-w-[16ch] text-4xl leading-[1.1] font-semibold tracking-tight text-balance sm:text-5xl xl:text-6xl">
          {t.title}
        </h1>
        <p className="mt-6 max-w-[54ch] text-lg leading-relaxed text-muted-foreground">{t.lede}</p>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-6">
          <Link to={entryPath} className={PRIMARY}>
            {t.start}
          </Link>
          <Link to="/workflow" className={TEXT_LINK}>
            {t.seeWorkflow}
          </Link>
        </div>
        <Link
          to="/first-paper"
          className="mt-8 inline-flex min-h-11 items-center text-base text-muted-foreground underline underline-offset-4 hover:text-foreground"
        >
          {commonCopy(locale).nav.firstPaperInvite}
        </Link>
      </div>
      <SamplePaper />
    </section>
  );
}

function Features() {
  const { locale } = useLocale();
  const t = marketingCopy(locale).features;

  return (
    <section id="features" className="border-y border-border bg-card">
      <div className="mx-auto grid max-w-screen-xl gap-10 px-4 py-16 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-16 lg:py-24">
        <div>
          <h2 className="max-w-[14ch] text-3xl leading-tight font-semibold tracking-tight text-balance sm:text-4xl">
            {t.title}
          </h2>
          <Link to="/features" className={`mt-4 ${TEXT_LINK}`}>
            {t.link}
          </Link>
        </div>
        <ul className="grid gap-x-12 gap-y-10 sm:grid-cols-2">
          {t.items.map(({ id, title, body }) => {
            const Icon = FEATURE_ICONS[id];
            return (
              <li key={id}>
                <Icon aria-hidden className="h-6 w-6 text-primary" strokeWidth={1.75} />
                <h3 className="mt-3 text-lg leading-snug font-semibold">{title}</h3>
                <p className="mt-1.5 max-w-[46ch] text-base leading-relaxed text-muted-foreground">
                  {body}
                </p>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

function Workflow() {
  const { locale } = useLocale();
  const t = marketingCopy(locale).workflow;

  return (
    <section id="workflow" className="mx-auto max-w-screen-xl px-4 py-16 sm:px-6 lg:py-24">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
        <h2 className="max-w-[22ch] text-3xl leading-tight font-semibold tracking-tight text-balance sm:text-4xl">
          {t.title}
        </h2>
        <Link to="/workflow" className={TEXT_LINK}>
          {t.link}
        </Link>
      </div>
      <ol className="mt-10 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
        {t.steps.map((step, index) => (
          <li key={step.title} className="flex gap-4 lg:block">
            <span
              aria-hidden
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-base font-semibold text-primary"
            >
              {index + 1}
            </span>
            <div>
              <h3 className="text-lg leading-snug font-semibold lg:mt-4">{step.title}</h3>
              <p className="mt-1.5 text-base leading-relaxed text-muted-foreground">{step.body}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Integrity() {
  const { locale } = useLocale();
  const t = marketingCopy(locale).integrity;

  return (
    <section id="integrity" className="mx-auto max-w-screen-xl px-4 pb-16 sm:px-6 lg:pb-24">
      <div className="grid gap-10 rounded-2xl bg-primary-soft px-6 py-10 sm:px-10 lg:grid-cols-2 lg:gap-16 lg:px-14 lg:py-16">
        <div>
          <h2 className="max-w-[18ch] text-3xl leading-tight font-semibold tracking-tight text-balance sm:text-4xl">
            {t.title}
          </h2>
          <p className="mt-4 max-w-[44ch] text-lg leading-relaxed">{t.body}</p>
          <Link to="/integrity" className={`mt-4 ${TEXT_LINK}`}>
            {t.link}
          </Link>
        </div>
        <dl className="space-y-6">
          {t.items.map((item) => (
            <div key={item.title}>
              <dt className="text-lg font-semibold">{item.title}</dt>
              <dd className="mt-1 text-base leading-relaxed">{item.body}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

function Closing() {
  const { locale } = useLocale();
  const t = marketingCopy(locale);
  const entryPath = useEditorEntryPath();

  return (
    <section className="border-t border-border bg-card">
      <div className="mx-auto flex max-w-screen-xl flex-col gap-6 px-4 py-14 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-2xl leading-tight font-semibold tracking-tight sm:text-3xl">
            {t.closing.title}
          </h2>
          <p className="mt-2 text-base text-muted-foreground">{t.closing.body}</p>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-6">
          <Link to={entryPath} className={PRIMARY}>
            {t.hero.start}
          </Link>
          <Link to="/pricing" className={TEXT_LINK}>
            {commonCopy(locale).nav.pricing} <ArrowRight aria-hidden className="h-4 w-4" />
          </Link>
        </div>
      </div>
    </section>
  );
}

function Index() {
  return (
    <MarketingLayout>
      <Hero />
      <Features />
      <Workflow />
      <Integrity />
      <Closing />
    </MarketingLayout>
  );
}
