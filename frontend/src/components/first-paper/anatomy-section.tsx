import { useState } from "react";

import { useLocale } from "@/components/locale-context";
import { PAPER_PARTS, READING_PASSES, type PaperPart } from "@/lib/first-paper";
import { firstPaperCopy } from "@/lib/first-paper-i18n";
import { cn } from "@/lib/utils";
import { GuideChapter } from "./section";
import { SourceLink } from "./source-link";

/**
 * How each part is drawn on the page: `lines` of text (shares of the width), and how broad its
 * subject is at the top and bottom edge (the hourglass beside the page, in percent).
 */
const DRAWING: Record<PaperPart, { lines: number[]; breadth: [number, number]; figure?: boolean }> =
  {
    title: { lines: [], breadth: [100, 100] },
    abstract: { lines: [1, 0.96, 0.6], breadth: [100, 100] },
    introduction: { lines: [1, 0.97, 1, 0.94, 0.7], breadth: [100, 62] },
    related: { lines: [1, 0.95, 0.8], breadth: [62, 40] },
    method: { lines: [0.98, 1, 0.93, 0.55], breadth: [40, 24] },
    results: { lines: [1, 0.7], breadth: [24, 24], figure: true },
    discussion: { lines: [1, 0.96, 1, 0.65], breadth: [24, 66] },
    conclusion: { lines: [1, 0.75], breadth: [66, 100] },
    references: { lines: [0.8, 0.9, 0.72], breadth: [100, 100] },
  };

function Hourglass({ part, active }: { part: PaperPart; active: boolean }) {
  const [top, bottom] = DRAWING[part].breadth;
  return (
    <svg
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      className="h-full w-full"
      aria-hidden
      focusable="false"
    >
      <polygon
        points={`${50 - top / 2},0 ${50 + top / 2},0 ${50 + bottom / 2},100 ${50 - bottom / 2},100`}
        fill={active ? "var(--editorial-accent)" : "var(--foreground)"}
        opacity={active ? 1 : 0.16}
      />
    </svg>
  );
}

function PartDrawing({ part }: { part: PaperPart }) {
  const { lines, figure } = DRAWING[part];
  if (part === "title") {
    return (
      <span className="flex flex-col items-center gap-1.5 py-1" aria-hidden>
        <span className="h-2.5 w-4/5 bg-foreground" />
        <span className="h-2.5 w-1/2 bg-foreground" />
        <span className="mt-1 h-1 w-1/3 bg-foreground/45" />
      </span>
    );
  }
  return (
    <span className={cn("flex flex-col gap-1.5", part === "abstract" && "px-[8%]")} aria-hidden>
      {figure ? (
        <span className="mb-1 flex h-14 items-end gap-2 border-b border-l border-foreground pl-3">
          {[38, 60, 52, 92].map((height, index) => (
            <span
              key={height}
              className={cn("w-1/6", index === 3 ? "bg-foreground/70" : "bg-foreground/30")}
              style={{ height: `${height}%` }}
            />
          ))}
        </span>
      ) : null}
      {lines.map((share, index) => (
        <span key={index} className="h-1 bg-foreground/25" style={{ width: `${share * 100}%` }} />
      ))}
    </span>
  );
}

function PartDetail({ part }: { part: PaperPart }) {
  const { locale } = useLocale();
  const t = firstPaperCopy(locale);
  const copy = t.parts[part];
  return (
    <>
      <h3 className="font-serif-display text-2xl font-black tracking-tight">{copy.name}</h3>
      <dl className="mt-4 space-y-4 font-body leading-relaxed">
        <div>
          <dt className="font-sans-ui text-sm font-semibold">{t.answersLabel}</dt>
          <dd className="mt-1 text-xl italic leading-snug">{copy.answers}</dd>
        </div>
        <div>
          <dt className="font-sans-ui text-sm font-semibold">{t.writeLabel}</dt>
          <dd className="mt-1">{copy.write}</dd>
        </div>
        <div>
          <dt className="font-sans-ui text-sm font-semibold">{t.mistakeLabel}</dt>
          <dd className="mt-1">{copy.mistake}</dd>
        </div>
      </dl>
    </>
  );
}

export function AnatomySection() {
  const { locale } = useLocale();
  const t = firstPaperCopy(locale);
  const [selected, setSelected] = useState<PaperPart>("abstract");
  const longest = Math.max(...READING_PASSES);

  return (
    <GuideChapter id="paper" title={t.paperTitle} lede={t.paperLede}>
      <div className="mt-10 grid gap-10 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-14">
        <div>
          <ol className="border border-foreground bg-[var(--hero-demo-surface)] py-4 pr-4 lg:pr-8">
            {PAPER_PARTS.map((part) => {
              const active = part === selected;
              return (
                <li key={part}>
                  <button
                    type="button"
                    onClick={() => setSelected(part)}
                    aria-pressed={active}
                    className="group grid min-h-11 w-full grid-cols-[3.25rem_1fr] items-stretch gap-x-3 text-left sm:grid-cols-[5rem_9rem_1fr]"
                  >
                    <span className="row-span-2 pl-3 sm:row-span-1">
                      <Hourglass part={part} active={active} />
                    </span>
                    <span
                      className={cn(
                        "self-center pt-2 font-sans-ui text-sm leading-tight sm:pt-0 sm:text-right",
                        active ? "font-semibold" : "text-muted-foreground",
                      )}
                    >
                      {t.parts[part].name}
                    </span>
                    <span
                      className={cn(
                        "col-start-2 border px-3 py-2.5 transition-colors sm:col-start-3",
                        active
                          ? "border-[color:var(--editorial-accent)] bg-[color:var(--editorial-accent)]/10"
                          : "border-transparent group-hover:border-foreground/35",
                      )}
                    >
                      <PartDrawing part={part} />
                    </span>
                  </button>
                  {active ? (
                    <div className="my-3 ml-4 border-l-4 border-[color:var(--editorial-accent)] pl-4 lg:hidden">
                      <PartDetail part={part} />
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ol>
          <p className="mt-3 font-sans-ui text-sm text-muted-foreground">{t.paperShape}</p>
        </div>

        <div aria-live="polite" className="hidden lg:block">
          <div className="sticky top-36 border-t-4 border-[color:var(--editorial-accent)] pt-5">
            <PartDetail part={selected} />
          </div>
        </div>
      </div>

      <div className="mt-14 border-t border-foreground/20 pt-8">
        <h3 className="font-serif-display text-2xl font-black tracking-tight">{t.reading.title}</h3>
        <p className="mt-1 font-body text-muted-foreground">{t.reading.lede}</p>
        <ol className="mt-6 space-y-6">
          {t.reading.passes.map((pass, index) => (
            <li key={pass.name}>
              <div className="flex items-center gap-3">
                <span
                  className="h-5 shrink-0 bg-[color:var(--editorial-accent)]"
                  style={{ width: `${(READING_PASSES[index] / longest) * 62}%` }}
                  aria-hidden
                />
                <span className="font-sans-ui text-sm">
                  <strong className="font-semibold">{pass.name}</strong>
                  <span className="block text-muted-foreground">{pass.time}</span>
                </span>
              </div>
              <p className="mt-2 max-w-2xl font-body leading-relaxed">{pass.how}</p>
            </li>
          ))}
        </ol>
        <p className="mt-5 font-sans-ui text-xs text-muted-foreground">{t.reading.note}</p>
        <SourceLink ids={["keshav"]} />
      </div>
    </GuideChapter>
  );
}
