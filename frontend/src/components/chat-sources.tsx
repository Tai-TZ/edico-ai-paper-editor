import { CornerDownRight, Loader2, Plus, Quote } from "lucide-react";
import { useId, useState } from "react";

import { useAsk, type AskOutcome } from "@/components/ask-context";
import { YearFilter } from "@/components/editor/research-controls";
import { ResearchWorkCard } from "@/components/editor/research-work-card";
import type { AddState } from "@/components/editor/use-research";
import { useLocale } from "@/components/locale-context";
import type { AskOptions, AskSource } from "@/lib/ask";
import { askCopy } from "@/lib/ask-i18n";
import { researchCopy } from "@/lib/research-i18n";

const ACTION =
  "inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-medium transition disabled:opacity-50";

function SourceCard({ source }: { source: AskSource }) {
  const { locale } = useLocale();
  const copy = researchCopy(locale);
  const actions = useAsk();
  const [state, setState] = useState<AddState>({ status: "idle" });
  const busy = state.status === "loading";

  const run = async (action: (source: AskSource) => Promise<AskOutcome>) => {
    setState({ status: "loading" });
    const { ok, message } = await action(source);
    setState({ status: ok ? "done" : "error", message });
  };

  const { cite, addToBib } = actions ?? {};
  return (
    <ResearchWorkCard
      work={source}
      canAdd={false}
      onAdd={() => undefined}
      addState={state}
      badge={
        <span className="shrink-0 rounded-full border border-border bg-muted px-2 py-0.5 text-[10px] font-medium text-foreground">
          {source.n}
        </span>
      }
      primaryAction={
        <>
          {cite ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void run(cite)}
              className={`${ACTION} border-primary bg-primary text-primary-foreground hover:bg-primary/90`}
            >
              {busy ? (
                <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
              ) : (
                <Quote className="h-3 w-3" aria-hidden />
              )}
              {copy.cite.cite}
            </button>
          ) : null}
          {source.in_bib_key ? (
            <span className="text-[10px] text-muted-foreground">
              {copy.work.inBib(source.in_bib_key)}
            </span>
          ) : addToBib ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void run(addToBib)}
              className={`${ACTION} border-border text-muted-foreground hover:bg-secondary`}
            >
              <Plus className="h-3 w-3" aria-hidden />
              {copy.work.addToBib}
            </button>
          ) : null}
        </>
      }
    >
      {source.abstract_snippet ? (
        <p className="mt-1 line-clamp-2 text-[10px] leading-relaxed text-muted-foreground">
          {source.abstract_snippet}
        </p>
      ) : null}
    </ResearchWorkCard>
  );
}

/** The papers under an `/ask` reply: the cited ones, then the ones read but not used. */
export function ChatSources({ sources }: { sources: AskSource[] }) {
  const { locale } = useLocale();
  const t = askCopy(locale);
  const cited = sources.filter((s) => s.cited);
  const others = sources.filter((s) => !s.cited);
  return (
    <section className="mt-3 space-y-2" aria-label={t.sources(cited.length)}>
      <p className="text-[11px] text-muted-foreground">
        {cited.length ? (
          <>
            <span className="font-semibold text-foreground">{t.sources(cited.length)}</span>
            {" · "}
            {t.abstractsOnly}
          </>
        ) : (
          t.noneCited
        )}
      </p>
      {cited.length ? (
        <ul className="space-y-2">
          {cited.map((source) => (
            <SourceCard key={source.id} source={source} />
          ))}
        </ul>
      ) : null}
      {others.length ? (
        <details>
          <summary className="cursor-pointer text-[11px] text-muted-foreground hover:text-foreground">
            {t.othersRead(others.length)}
          </summary>
          <ul className="mt-2 space-y-2">
            {others.map((source) => (
              <SourceCard key={source.id} source={source} />
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}

/** Questions to ask next; one press sends it. */
export function ChatFollowUps({ questions }: { questions: string[] }) {
  const { locale } = useLocale();
  const t = askCopy(locale);
  const ask = useAsk()?.ask;
  return (
    <section className="mt-3" aria-label={t.followUps}>
      <p className="text-[11px] font-semibold text-foreground">{t.followUps}</p>
      <ul className="mt-1 divide-y divide-border/50">
        {questions.map((question) => (
          <li key={question}>
            <button
              type="button"
              disabled={!ask}
              onClick={() => ask?.(question)}
              className="flex w-full items-start gap-1.5 py-1.5 text-left text-xs text-foreground transition hover:text-primary disabled:opacity-60"
            >
              <CornerDownRight className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
              {question}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Where `/ask` searches, shown above the composer while the command is being typed. */
export function AskOptionsBar() {
  const { locale } = useLocale();
  const t = askCopy(locale);
  const id = useId();
  const ask = useAsk();
  if (!ask) return null;
  const { options, setOptions } = ask;
  return (
    <div className="mb-1.5 flex flex-wrap items-center gap-x-4 gap-y-1">
      <label
        htmlFor={`${id}-scope`}
        className="flex items-center gap-1.5 text-[11px] text-muted-foreground"
      >
        {t.searchIn}
        <select
          id={`${id}-scope`}
          value={options.scope}
          onChange={(e) => setOptions({ ...options, scope: e.target.value as AskOptions["scope"] })}
          className="rounded-md border border-border/60 bg-background px-1.5 py-1 text-[11px] text-foreground"
        >
          <option value="all">{t.scopeAll}</option>
          <option value="library">{t.scopeLibrary}</option>
        </select>
      </label>
      {options.scope === "all" ? (
        <YearFilter
          id={`${id}-year`}
          value={options.fromYear}
          onChange={(fromYear) => setOptions({ ...options, fromYear })}
        />
      ) : null}
    </div>
  );
}
