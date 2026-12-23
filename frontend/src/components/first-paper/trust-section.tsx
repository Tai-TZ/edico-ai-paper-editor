import { Check, TriangleAlert } from "lucide-react";
import { useState } from "react";

import { useLocale } from "@/components/locale-context";
import { trustVerdict, type TrustAnswer } from "@/lib/first-paper";
import { firstPaperCopy } from "@/lib/first-paper-i18n";
import { cn } from "@/lib/utils";
import { GuideChapter } from "./section";
import { SourceLink } from "./source-link";

export function TrustSection() {
  const { locale } = useLocale();
  const t = firstPaperCopy(locale);
  const [answers, setAnswers] = useState<TrustAnswer[]>(() => t.trustQuestions.map(() => null));
  const verdict = trustVerdict(answers);
  const message = {
    start: t.trustResult.start,
    warn: t.trustResult.warn(verdict.count),
    more: t.trustResult.more(verdict.count),
    good: t.trustResult.good,
  }[verdict.kind];

  const answer = (index: number, value: TrustAnswer) =>
    setAnswers((current) =>
      current.map((a, i) => (i === index ? (a === value ? null : value) : a)),
    );

  return (
    <GuideChapter id="trust" title={t.trustTitle} lede={t.trustLede}>
      <ol className="mt-10 border-y border-foreground">
        {t.trustQuestions.map((question, index) => (
          <li
            key={index}
            className="grid items-center gap-3 border-t border-foreground/20 py-4 first:border-t-0 md:grid-cols-[1fr_auto] md:gap-8"
          >
            <p id={`trust-q${index}`} className="font-body text-lg leading-snug">
              {question}
            </p>
            <div role="group" aria-labelledby={`trust-q${index}`} className="flex gap-2">
              {(["yes", "no"] as const).map((value) => {
                const active = answers[index] === value;
                return (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => answer(index, value)}
                    className={cn(
                      "min-h-11 border px-4 font-sans-ui text-sm transition-colors",
                      !active && "border-foreground/35 hover:border-foreground",
                      active &&
                        value === "yes" &&
                        "border-foreground bg-foreground text-background",
                      active &&
                        value === "no" &&
                        "border-[color:var(--destructive)] bg-[color:var(--destructive)] text-white",
                    )}
                  >
                    {value === "yes" ? t.trustYes : t.trustNo}
                  </button>
                );
              })}
            </div>
          </li>
        ))}
      </ol>
      <div
        role="status"
        className={cn(
          "mt-6 flex items-start gap-3 border-l-4 py-1 pl-4 font-serif-display text-xl font-bold leading-snug",
          verdict.kind === "warn"
            ? "border-[color:var(--destructive)]"
            : "border-[color:var(--editorial-accent)]",
        )}
      >
        {verdict.kind === "warn" ? (
          <TriangleAlert
            className="mt-0.5 h-6 w-6 shrink-0 text-[color:var(--destructive)]"
            aria-hidden
          />
        ) : null}
        {verdict.kind === "good" ? (
          <Check
            className="mt-0.5 h-6 w-6 shrink-0 text-[color:var(--editorial-accent)]"
            aria-hidden
          />
        ) : null}
        <p>{message}</p>
      </div>
      <SourceLink ids={["tcs", "tca", "doaj"]} />
    </GuideChapter>
  );
}
