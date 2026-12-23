import { ArrowDown, ArrowRight, CornerDownRight } from "lucide-react";

import { useLocale } from "@/components/locale-context";
import { ACCEPTED_OF_100 } from "@/lib/first-paper";
import { firstPaperCopy } from "@/lib/first-paper-i18n";
import { cn } from "@/lib/utils";
import { GuideChapter } from "./section";
import { SourceLink } from "./source-link";

function ReviewFlow() {
  const { locale } = useLocale();
  const t = firstPaperCopy(locale).reviewFlow;
  const nodes = [t.submit, t.editor, t.reviewers, t.decision];
  return (
    <div role="group" aria-label={t.aria} className="mt-10">
      {/* The way back: a revised paper returns to the reviewers. */}
      <div aria-hidden className="hidden grid-cols-4 md:grid">
        <div className="relative col-span-2 col-start-3 h-14">
          <div className="absolute inset-x-1/4 bottom-0 top-6 border-x-2 border-t-2 border-dashed border-[color:var(--editorial-accent)]" />
          <ArrowDown
            className="absolute bottom-[-0.35rem] left-1/4 h-5 w-5 -translate-x-1/2 text-[color:var(--editorial-accent)]"
            strokeWidth={2.5}
          />
          <p className="absolute inset-x-0 top-0 text-center font-sans-ui text-sm">{t.revise}</p>
        </div>
      </div>

      <ol className="grid md:grid-cols-4">
        {nodes.map((node, index) => (
          <li key={node} className="relative md:pr-8 md:last:pr-0">
            <div
              className={cn(
                "flex min-h-20 items-center justify-center border-2 border-foreground px-4 text-center font-serif-display text-lg font-black leading-tight",
                index === 3 ? "bg-foreground text-background" : "bg-[var(--hero-demo-surface)]",
              )}
            >
              {node}
            </div>
            {index < 3 ? (
              <>
                <ArrowRight
                  className="absolute right-1.5 top-10 hidden h-5 w-5 -translate-y-1/2 md:block"
                  strokeWidth={2}
                  aria-hidden
                />
                {index === 1 ? null : (
                  <ArrowDown
                    className="mx-auto my-1.5 h-5 w-5 md:hidden"
                    strokeWidth={2}
                    aria-hidden
                  />
                )}
              </>
            ) : null}
            {index === 1 ? (
              <>
                <p className="flex gap-2 py-3 font-body text-sm leading-snug">
                  <CornerDownRight
                    className="h-4 w-4 shrink-0 text-[color:var(--destructive)]"
                    strokeWidth={2}
                    aria-hidden
                  />
                  {t.deskReject}
                </p>
                <ArrowDown
                  className="mx-auto mb-1.5 h-5 w-5 md:hidden"
                  strokeWidth={2}
                  aria-hidden
                />
              </>
            ) : null}
          </li>
        ))}
      </ol>

      <ul className="mt-4 grid border border-foreground/35 sm:grid-cols-2 lg:grid-cols-4">
        {t.outcomes.map((outcome, index) => (
          <li
            key={outcome.name}
            className={cn(
              "p-4",
              index > 0 && "border-t border-foreground/20 sm:border-t-0",
              index % 2 === 1 && "sm:border-l sm:border-foreground/20",
              index > 1 && "sm:border-t sm:border-foreground/20 lg:border-t-0",
              index === 2 && "lg:border-l",
            )}
          >
            <p className="font-serif-display text-lg font-black">{outcome.name}</p>
            <p className="mt-1 font-body text-[0.95rem] leading-snug">{outcome.next}</p>
            {index === 1 || index === 2 ? (
              <p className="mt-2 flex items-center gap-1.5 font-sans-ui text-xs text-muted-foreground">
                <span
                  aria-hidden
                  className="inline-block w-5 border-t-2 border-dashed border-[color:var(--editorial-accent)]"
                />
                {t.revise}
              </p>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** One hundred submitted papers as squares, the accepted ones filled. */
function Hundred({ name, accepted }: { name: string; accepted: number }) {
  const { locale } = useLocale();
  const t = firstPaperCopy(locale).accepted;
  return (
    <figure>
      <div className="grid grid-cols-10 gap-[3px]" aria-hidden>
        {Array.from({ length: 100 }, (_, index) => (
          <span
            key={index}
            className={cn(
              "aspect-square border",
              index < accepted
                ? "border-[color:var(--editorial-accent)] bg-[color:var(--editorial-accent)]"
                : "border-foreground/30",
            )}
          />
        ))}
      </div>
      <figcaption className="mt-3 font-sans-ui text-sm">
        <strong className="font-semibold">{name}</strong>
        <span className="block text-muted-foreground">{t.of100(accepted)}</span>
      </figcaption>
    </figure>
  );
}

export function ReviewSection() {
  const { locale } = useLocale();
  const t = firstPaperCopy(locale);
  return (
    <GuideChapter id="review" title={t.reviewTitle} lede={t.reviewLede}>
      <ReviewFlow />
      <div className="mt-14 grid gap-14 lg:grid-cols-2">
        <div>
          <h3 className="font-serif-display text-2xl font-black tracking-tight">
            {t.accepted.title}
          </h3>
          <div className="mt-5 grid max-w-md grid-cols-2 gap-8">
            <Hundred name={t.accepted.nature} accepted={ACCEPTED_OF_100.nature} />
            <Hundred name={t.accepted.plos} accepted={ACCEPTED_OF_100.plos} />
          </div>
          <p className="mt-4 max-w-md font-body text-sm leading-relaxed text-muted-foreground">
            {t.accepted.note}
          </p>
          <SourceLink ids={["nature", "plos"]} />
        </div>
        <div>
          <h3 className="font-serif-display text-2xl font-black tracking-tight">{t.reply.title}</h3>
          <ul className="mt-5 divide-y divide-foreground/15 border-y border-foreground/15 font-body leading-relaxed">
            {t.reply.tips.map((tip) => (
              <li key={tip} className="py-3">
                {tip}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </GuideChapter>
  );
}
