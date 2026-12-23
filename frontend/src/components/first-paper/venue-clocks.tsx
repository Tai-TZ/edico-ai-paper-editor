import { useLocale } from "@/components/locale-context";
import { CLOCKS } from "@/lib/first-paper";
import { firstPaperCopy } from "@/lib/first-paper-i18n";
import { cn } from "@/lib/utils";
import { SourceLink } from "./source-link";

const SCALE_DAYS = 210;
const TICKS = [0, 50, 100, 150, 200];
const at = (day: number) => `${(day / SCALE_DAYS) * 100}%`;

type Mark = { day: number; label: string; side: "above" | "below"; align?: "start" | "end" };

function Track({ name, marks }: { name: string; marks: Mark[] }) {
  const { locale } = useLocale();
  const t = firstPaperCopy(locale).clocks;
  const last = marks[marks.length - 1].day;
  return (
    <div>
      <h4 className="font-sans-ui text-sm font-semibold">{name}</h4>
      <ol className="relative mt-3 h-28">
        <li
          aria-hidden
          className="absolute top-1/2 h-0.5 -translate-y-1/2 bg-foreground"
          style={{ width: at(last) }}
        />
        {marks.map((mark) => (
          <li key={mark.label} className="absolute inset-y-0" style={{ left: at(mark.day) }}>
            <span
              aria-hidden
              className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 bg-[color:var(--editorial-accent)] ring-2 ring-background"
            />
            <span
              className={cn(
                "absolute w-max max-w-32 font-sans-ui text-xs leading-tight sm:text-sm",
                mark.side === "above" ? "bottom-[calc(50%+0.75rem)]" : "top-[calc(50%+0.75rem)]",
                mark.align === "start" && "-left-2 text-left",
                mark.align === "end" && "-right-2 text-right",
                !mark.align && "-translate-x-1/2 text-center",
              )}
            >
              {mark.label}
              {mark.day > 0 ? (
                <span className="block text-muted-foreground">{t.days(mark.day)}</span>
              ) : null}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Two real timelines on one scale: a conference with a fixed date, a journal with rounds. */
export function VenueClocks() {
  const { locale } = useLocale();
  const t = firstPaperCopy(locale).clocks;
  return (
    <div>
      <h3 className="font-serif-display text-2xl font-black tracking-tight">{t.title}</h3>
      <p className="mt-1 font-body text-muted-foreground">{t.lede}</p>
      <div className="mt-6 space-y-4 px-2">
        <Track
          name={t.neurips}
          marks={[
            { day: 0, label: t.submitted, side: "above", align: "start" },
            { day: CLOCKS.neurips.decision, label: t.decision, side: "above" },
          ]}
        />
        <Track
          name={t.plos}
          marks={[
            { day: 0, label: t.submitted, side: "above", align: "start" },
            { day: CLOCKS.plos.firstDecision, label: t.firstDecision, side: "below" },
            { day: CLOCKS.plos.accepted, label: t.accepted, side: "above" },
            { day: CLOCKS.plos.published, label: t.published, side: "below", align: "end" },
          ]}
        />
        <div aria-hidden className="relative h-6 border-t border-foreground/25">
          {TICKS.map((tick) => (
            <span
              key={tick}
              className="absolute top-0 border-l border-foreground/25 pl-1 pt-1 font-sans-ui text-xs tabular-nums text-muted-foreground"
              style={{ left: at(tick) }}
            >
              {tick}
            </span>
          ))}
        </div>
      </div>
      <p className="mt-3 max-w-2xl font-body text-sm leading-relaxed text-muted-foreground">
        {t.note}
      </p>
      <SourceLink ids={["neurips", "plos"]} />
    </div>
  );
}
