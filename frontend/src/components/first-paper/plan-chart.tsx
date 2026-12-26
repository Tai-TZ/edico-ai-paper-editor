import type { ReactNode } from "react";

import { useLocale } from "@/components/locale-context";
import { STEP_IDS, type StepId } from "@/lib/first-paper";
import { firstPaperCopy } from "@/lib/first-paper-i18n";
import {
  afterSubmission,
  axisTicks,
  fromDay,
  STEPS_AFTER,
  STEPS_BEFORE,
  toDay,
  type PlanVenue,
  type SubmissionPlan,
} from "@/lib/submission-plan";
import { cn } from "@/lib/utils";

/** Share of the width that shows the days before the deadline; the rest is "after". */
const BEFORE = 84;
/** Keeps the drawing in line with the column of bars, which starts after the step names. */
const TRACK = "absolute inset-x-0 lg:left-[21rem]";
/** Short plans are drawn with a box per day, longer ones with a box per week. */
const DAY_BOXES_UP_TO = 45;
const BOXES = "linear-gradient(to right, currentColor calc(100% - 2px), transparent 0)";
const HATCH = "repeating-linear-gradient(135deg, currentColor 0 1px, transparent 1px 6px)";

function Row({
  number,
  title,
  when,
  box,
  bar,
}: {
  number: number;
  title: string;
  when: string;
  box?: ReactNode;
  bar?: ReactNode;
}) {
  return (
    <li className="relative grid gap-1.5 py-2.5 lg:grid-cols-[20rem_minmax(0,1fr)] lg:items-center lg:gap-4">
      <div className="flex items-start gap-3">
        <span className="flex h-6 w-6 shrink-0 items-center justify-center">{box}</span>
        {/* On a phone the names sit above the bars, so they stop short of the deadline line. */}
        <span className="min-w-0 max-w-[74%] leading-snug lg:max-w-none">
          <span className="font-display text-lg font-semibold">
            {number}. {title}
          </span>
          <span className="block font-sans-ui text-sm text-muted-foreground">{when}</span>
        </span>
      </div>
      <div aria-hidden className={cn("relative h-5 lg:h-7", !bar && "hidden lg:block")}>
        {bar}
      </div>
    </li>
  );
}

/** The steps as a staircase of bars that comes down to the deadline. */
export function PlanChart({
  today,
  deadline,
  venue,
  plan,
  done,
  onToggle,
}: {
  today: string;
  deadline: string;
  venue: PlanVenue;
  plan: SubmissionPlan;
  done: readonly StepId[];
  onToggle: (id: StepId) => void;
}) {
  const { locale } = useLocale();
  const copy = firstPaperCopy(locale);
  const t = copy.plan;

  const start = toDay(today) ?? 0;
  const boxDays = plan.days <= DAY_BOXES_UP_TO ? 1 : 7;
  const lastStep = plan.steps.at(-1);
  const tag = locale === "vi" ? "vi-VN" : "en-GB";
  const show = (iso: string, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(tag, { ...options, timeZone: "UTC" }).format(
      new Date(`${iso}T00:00:00Z`),
    );
  const month = locale === "vi" ? "numeric" : "short";
  const date = (iso: string) =>
    show(iso, {
      day: "numeric",
      month,
      // Dates less than a year away cannot be mistaken for another year.
      ...((toDay(iso) ?? 0) - start < 330 ? {} : { year: "numeric" }),
    });

  const at = (day: number) => (plan.days > 0 ? (day / plan.days) * BEFORE : BEFORE);
  const after = afterSubmission(deadline, venue);
  const afterText = {
    review: t.after[venue].review(date(after.reply)),
    publish: t.after[venue].publish(after.published ? date(after.published) : ""),
  };

  return (
    <div className="relative mt-8 pb-16 pt-14 lg:pb-9">
      <div aria-hidden className={cn(TRACK, "bottom-16 top-0 lg:bottom-9")}>
        {axisTicks(today, plan.days)
          // Marks next to "today" or the deadline would run into those labels.
          .filter((tick) => at(tick.at) > 16 && at(tick.at) < BEFORE - 13)
          .map((tick) => (
            <span
              key={tick.date}
              className="absolute bottom-0 top-8 border-l border-border pl-1 font-sans-ui text-xs text-muted-foreground"
              style={{ left: `${at(tick.at)}%` }}
            >
              {show(tick.date, { day: "numeric", month })}
            </span>
          ))}
        <span className="absolute left-0 top-8 font-sans-ui text-xs font-semibold">{t.today}</span>
        <span
          className="absolute inset-y-0 w-0.5 bg-[color:var(--editorial-accent)]"
          style={{ left: `${BEFORE}%` }}
        >
          <span className="absolute right-0 top-0 whitespace-nowrap rounded-md rounded-br-none bg-[color:var(--editorial-accent)] px-2 py-1 font-sans-ui text-xs font-semibold text-background">
            {t.submit} {date(deadline)}
          </span>
          <span className="absolute left-2 top-8 whitespace-nowrap font-sans-ui text-xs text-muted-foreground">
            {t.afterwards}
          </span>
        </span>
      </div>

      <ol>
        {STEPS_BEFORE.map((id) => {
          const step = plan.steps.find((s) => s.id === id);
          const finished = done.includes(id);
          return (
            <Row
              key={id}
              number={STEP_IDS.indexOf(id) + 1}
              title={copy.steps[id].title}
              when={step ? t.until(step.to - step.from, date(fromDay(start + step.to))) : t.done}
              box={
                <input
                  type="checkbox"
                  checked={finished}
                  onChange={() => onToggle(id)}
                  aria-label={`${copy.steps[id].title}: ${t.done}`}
                  className="h-5 w-5 cursor-pointer accent-[color:var(--editorial-accent)]"
                />
              }
              bar={
                step ? (
                  <>
                    <span
                      className={cn(
                        "absolute inset-y-0 min-w-1 overflow-hidden rounded-sm transition-[left,width] duration-300 motion-reduce:transition-none",
                        step === plan.steps[0] ? "text-primary" : "text-primary/45",
                      )}
                      style={{
                        left: `${at(step.from)}%`,
                        width: `${at(step.to) - at(step.from)}%`,
                        backgroundImage: BOXES,
                        backgroundSize: `${(boxDays / Math.max(1, step.to - step.from)) * 100}% 100%`,
                      }}
                    />
                    {step === lastStep && plan.spare > 0 ? (
                      <span
                        className="absolute inset-y-0 text-primary/60"
                        style={{
                          left: `${at(step.to)}%`,
                          width: `${at(plan.spare)}%`,
                          backgroundImage: HATCH,
                        }}
                      />
                    ) : null}
                  </>
                ) : null
              }
            />
          );
        })}
        {STEPS_AFTER.map((id, i) => (
          <Row
            key={id}
            number={STEP_IDS.indexOf(id) + 1}
            title={copy.steps[id].title}
            when={afterText[id]}
            bar={
              <span
                className="absolute inset-y-0 right-0 border border-r-0 border-dashed border-border"
                style={{ left: `${BEFORE + 2 + i * 7}%` }}
              />
            }
          />
        ))}
      </ol>
      {plan.steps.length > 0 ? (
        <p className="absolute inset-x-0 bottom-0 font-sans-ui text-sm text-muted-foreground">
          {t.legend(boxDays === 1, plan.spare > 0)}
        </p>
      ) : null}
    </div>
  );
}
