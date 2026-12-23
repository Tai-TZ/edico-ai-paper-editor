import { Check } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { useLocale } from "@/components/locale-context";
import { nextStep, STEP_IDS, type Role, type StepId } from "@/lib/first-paper";
import { firstPaperCopy } from "@/lib/first-paper-i18n";
import { cn } from "@/lib/utils";
import { JourneySheet } from "./journey-sheet";
import { GuideChapter } from "./section";

const BUTTON =
  "inline-flex min-h-11 items-center gap-2 border px-4 font-sans-ui text-sm transition-colors disabled:pointer-events-none disabled:opacity-35";

export function StepsSection({
  role,
  done,
  loaded,
  onToggle,
}: {
  role: Role;
  done: readonly StepId[];
  loaded: boolean;
  onToggle: (id: StepId) => void;
}) {
  const { locale } = useLocale();
  const t = firstPaperCopy(locale);
  const [current, setCurrent] = useState<StepId>("question");

  // Come back to where the reader stopped, once, when the saved progress arrives.
  const resumed = useRef(false);
  useEffect(() => {
    if (!loaded || resumed.current) return;
    resumed.current = true;
    setCurrent(nextStep(done));
  }, [loaded, done]);

  const index = STEP_IDS.indexOf(current);
  const step = t.steps[current];
  const isDone = done.includes(current);

  const markDone = () => {
    onToggle(current);
    const following = STEP_IDS[index + 1];
    if (!isDone && following) setCurrent(following);
  };

  return (
    <GuideChapter id="steps" title={t.stepsTitle} lede={t.stepsLede}>
      <ol className="mt-10 grid grid-cols-8 border-y border-foreground">
        {STEP_IDS.map((id, i) => {
          const active = id === current;
          const finished = done.includes(id);
          return (
            <li key={id} className={cn(i > 0 && "border-l border-foreground/20")}>
              <button
                type="button"
                onClick={() => setCurrent(id)}
                aria-current={active ? "step" : undefined}
                className={cn(
                  "relative flex h-full min-h-12 w-full flex-col items-center gap-2 px-1 py-3 transition-colors lg:items-start lg:px-3 lg:py-4 lg:text-left",
                  active ? "bg-foreground text-background" : "hover:bg-foreground/5",
                )}
              >
                <span className="flex h-6 items-center gap-1.5 font-serif-display text-xl font-black leading-none">
                  {i + 1}
                  {finished ? (
                    <Check
                      className={cn(
                        "h-4 w-4",
                        active ? "text-background" : "text-[color:var(--editorial-accent)]",
                      )}
                      strokeWidth={3}
                      aria-hidden
                    />
                  ) : null}
                </span>
                <span className="sr-only font-sans-ui text-sm leading-snug lg:not-sr-only">
                  {t.steps[id].title}
                </span>
                {finished ? <span className="sr-only">{t.stepDone}</span> : null}
              </button>
            </li>
          );
        })}
      </ol>

      <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-14">
        <div className="mx-auto w-full max-w-[15rem] lg:max-w-[26rem]">
          <JourneySheet step={current} />
          <p className="mt-3 text-center font-sans-ui text-sm text-muted-foreground lg:text-left">
            {t.progress(done.length, STEP_IDS.length)}
          </p>
        </div>

        <div className="lg:min-h-[40rem]">
          <h3 className="font-serif-display text-2xl font-black leading-tight tracking-tight lg:text-3xl">
            {index + 1}. {step.title}
          </h3>
          <p className="mt-1 font-body text-lg italic text-muted-foreground">{step.summary}</p>

          <h4 className="mt-6 font-sans-ui text-sm font-semibold">{t.todoLabel}</h4>
          <ol className="mt-2 space-y-2 font-body leading-relaxed">
            {step.todo.map((item, i) => (
              <li key={item} className="grid grid-cols-[1.5rem_1fr]">
                <span className="font-serif-display font-bold text-[color:var(--editorial-accent)]">
                  {String.fromCharCode(97 + i)}
                </span>
                {item}
              </li>
            ))}
          </ol>

          <dl className="mt-6 divide-y divide-foreground/15 border-y border-foreground/15 font-body leading-relaxed">
            {[
              [t.outputLabel, step.output],
              [t.mistakeLabel, step.mistake],
              [t.forYouLabel(t.roles[role]), step.forRole[role]],
              [t.edicoLabel, step.edico],
            ].map(([label, text]) => (
              <div key={label} className="grid gap-1 py-3 sm:grid-cols-[10rem_1fr] sm:gap-4">
                <dt className="pt-0.5 font-sans-ui text-sm font-semibold">{label}</dt>
                <dd>{text}</dd>
              </div>
            ))}
          </dl>

          <div className="mt-6 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={markDone}
              className={cn(
                BUTTON,
                isDone
                  ? "border-foreground hover:bg-foreground/5"
                  : "border-foreground bg-foreground text-background hover:bg-[color:var(--editorial-accent)]",
              )}
            >
              <Check className="h-4 w-4" strokeWidth={2} aria-hidden />
              {isDone ? t.undoDone : t.markDone}
            </button>
            <button
              type="button"
              disabled={index === 0}
              onClick={() => setCurrent(STEP_IDS[index - 1])}
              className={cn(BUTTON, "border-foreground/35 hover:border-foreground")}
            >
              {t.previous}
            </button>
            <button
              type="button"
              disabled={index === STEP_IDS.length - 1}
              onClick={() => setCurrent(STEP_IDS[index + 1])}
              className={cn(BUTTON, "border-foreground/35 hover:border-foreground")}
            >
              {t.next}
            </button>
          </div>
        </div>
      </div>
    </GuideChapter>
  );
}
