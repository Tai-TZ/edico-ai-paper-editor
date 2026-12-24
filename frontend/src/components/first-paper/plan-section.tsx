import { CalendarPlus } from "lucide-react";
import { useId } from "react";

import { useLocale } from "@/components/locale-context";
import type { StepId } from "@/lib/first-paper";
import { firstPaperCopy } from "@/lib/first-paper-i18n";
import {
  addMonths,
  buildIcs,
  calendarEntries,
  endOfDayAoE,
  PLAN_VENUES,
  planBack,
} from "@/lib/submission-plan";
import { ChoiceGroup } from "./choice-group";
import { PlanChart } from "./plan-chart";
import { GuideChapter } from "./section";
import { SourceLink } from "./source-link";
import { useSubmissionPlan } from "./use-submission-plan";

const QUICK_MONTHS = [1, 3, 6] as const;
const EXAMPLE_MONTHS = 3;

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/calendar;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

/** Pick a deadline, see when each step has to be finished. */
export function PlanSection({
  done,
  onToggle,
}: {
  done: readonly StepId[];
  onToggle: (id: StepId) => void;
}) {
  const { locale } = useLocale();
  const copy = firstPaperCopy(locale);
  const t = copy.plan;
  const inputId = useId();
  const { today, text, deadline, venue, setDeadline, setVenue } = useSubmissionPlan();

  const target = deadline ?? (today ? addMonths(today, EXAMPLE_MONTHS) : null);
  const plan = today && target ? planBack(today, target, done) : null;
  const aoe = target ? endOfDayAoE(target) : null;

  const exportCalendar = () => {
    if (!today || !target || !plan) return;
    const entries = calendarEntries(today, target, plan, {
      finish: (id) => t.calendarFinish(copy.steps[id].title),
      deadline: t.calendarDeadline,
    });
    download(`edico-plan-${target}.ics`, buildIcs(entries, target, new Date()));
  };

  const message = (() => {
    if (!plan) return null;
    if (plan.status === "passed") return t.passed;
    if (plan.status === "ready") return t.ready(plan.days);
    if (plan.status === "tight") return t.tight(plan.needed, plan.days);
    return null;
  })();

  return (
    <GuideChapter id="plan" title={t.title} lede={t.lede}>
      <div className="mt-8 flex flex-wrap items-end gap-x-10 gap-y-6">
        <div>
          <label htmlFor={inputId} className="block font-sans-ui text-sm font-semibold">
            {t.deadline}
          </label>
          <input
            id={inputId}
            type="date"
            min={today ?? undefined}
            value={text}
            onChange={(event) => setDeadline(event.target.value)}
            className="mt-2 h-11 border border-foreground bg-background px-3 font-sans-ui text-base"
          />
        </div>
        <div role="group" aria-label={t.quick}>
          <p aria-hidden className="font-sans-ui text-sm font-semibold">
            {t.quick}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {QUICK_MONTHS.map((months) => (
              <button
                key={months}
                type="button"
                disabled={!today}
                onClick={() => today && setDeadline(addMonths(today, months))}
                className="min-h-11 border border-foreground/35 px-4 font-sans-ui text-sm transition-colors hover:border-foreground"
              >
                {t.months(months)}
              </button>
            ))}
          </div>
        </div>
        <ChoiceGroup
          label={t.venue}
          options={PLAN_VENUES.map((value) => ({ value, label: t.venues[value] }))}
          value={venue}
          onChange={setVenue}
        />
      </div>

      {/* The plan needs the reader's date, so it appears once the page runs in the browser. */}
      <div className="mt-10 min-h-[36rem]">
        {today && target && plan ? (
          <>
            <div aria-live="polite">
              {plan.status === "ok" || plan.status === "tight" ? (
                <p className="font-serif-display text-2xl font-black tracking-tight lg:text-3xl">
                  {t.summary(plan.days, plan.spare)}
                </p>
              ) : null}
              {message ? (
                <p className="mt-3 max-w-2xl border-l-4 border-[color:var(--editorial-accent)] pl-4 font-body text-lg leading-relaxed">
                  {message}
                </p>
              ) : null}
            </div>
            {plan.status === "passed" ? null : (
              <>
                <p className="mt-2 font-body text-muted-foreground">
                  {deadline ? t.tick : t.example}
                </p>
                <PlanChart
                  today={today}
                  deadline={target}
                  venue={venue}
                  plan={plan}
                  done={done}
                  onToggle={onToggle}
                />
                {deadline ? (
                  <button
                    type="button"
                    onClick={exportCalendar}
                    className="mt-8 inline-flex min-h-11 items-center gap-2 border border-foreground bg-foreground px-4 font-sans-ui text-sm text-background transition-colors hover:bg-[color:var(--editorial-accent)]"
                  >
                    <CalendarPlus className="h-4 w-4" strokeWidth={2} aria-hidden />
                    {t.calendar}
                  </button>
                ) : null}
                <div className="mt-8 grid gap-4 font-body text-sm leading-relaxed text-muted-foreground lg:grid-cols-2 lg:gap-14">
                  <p>{t.method}</p>
                  {aoe ? (
                    <p>
                      {t.aoe(
                        new Intl.DateTimeFormat(locale === "vi" ? "vi-VN" : "en-GB", {
                          weekday: "long",
                          day: "numeric",
                          month: "long",
                          hour: "2-digit",
                          minute: "2-digit",
                        }).format(aoe),
                      )}
                    </p>
                  ) : null}
                </div>
                <SourceLink ids={["neurips", "plos"]} />
              </>
            )}
          </>
        ) : null}
      </div>
    </GuideChapter>
  );
}
