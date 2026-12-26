import { useState } from "react";
import { Check, RotateCcw, X } from "lucide-react";
import { useLocale } from "@/components/locale-context";
import { marketingCopy, SAMPLE_PAPER, type SampleEditCopy } from "@/lib/marketing-i18n";

const [beforeGrammar, beforeClaim, beforeWording, end] = SAMPLE_PAPER.parts;

type EditId = SampleEditCopy["id"];
type Decision = "accepted" | "refused";

/** The product in one picture: a paper, marked changes, and an author who decides. No AI is called. */
export function SamplePaper() {
  const { locale } = useLocale();
  const t = marketingCopy(locale).samplePaper;
  const [decided, setDecided] = useState<Partial<Record<EditId, Decision>>>({});
  const current = t.edits.findIndex((edit) => !decided[edit.id]);
  const edit = t.edits[current];

  const decide = (decision: Decision) => {
    if (edit) setDecided((prev) => ({ ...prev, [edit.id]: decision }));
  };

  const passage = (id: EditId) => {
    const { before, after } = SAMPLE_PAPER.edits[id];
    if (decided[id]) return <span>{decided[id] === "accepted" ? after : before}</span>;
    return (
      <span className={`sample-paper-change${edit?.id === id ? " is-current" : ""}`}>
        <del>{before}</del> <ins>{after}</ins>
      </span>
    );
  };

  return (
    <section className="sample-paper" aria-label={t.label}>
      <div className="sample-paper-sheet" lang="en">
        <p className="sample-paper-title">{SAMPLE_PAPER.title}</p>
        <p className="sample-paper-author">{SAMPLE_PAPER.author}</p>
        <p className="sample-paper-heading">{SAMPLE_PAPER.abstract}</p>
        <p>
          {beforeGrammar} {passage("grammar")} {beforeClaim} {passage("claim")} {beforeWording}{" "}
          {passage("wording")} {end}
        </p>
        <p className="sample-paper-section">1&ensp;{SAMPLE_PAPER.introduction}</p>
        <p>{SAMPLE_PAPER.opening}</p>
      </div>

      <div className="sample-paper-note" aria-live="polite">
        {edit ? (
          <>
            <div className="flex items-baseline justify-between gap-3">
              <p className="text-sm font-semibold">{edit.label}</p>
              <p className="text-xs text-muted-foreground tabular-nums">
                {t.progress(current + 1, t.edits.length)}
              </p>
            </div>
            <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{edit.reason}</p>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => decide("accepted")}
                className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
              >
                <Check aria-hidden className="h-4 w-4" /> {t.accept}
              </button>
              <button
                type="button"
                onClick={() => decide("refused")}
                className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-md border border-border px-3 text-sm font-medium transition-colors hover:bg-secondary"
              >
                <X aria-hidden className="h-4 w-4" /> {t.refuse}
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="text-sm leading-relaxed">{t.done}</p>
            <button
              type="button"
              onClick={() => setDecided({})}
              className="mt-4 inline-flex h-10 items-center gap-1.5 rounded-md border border-border px-3 text-sm font-medium transition-colors hover:bg-secondary"
            >
              <RotateCcw aria-hidden className="h-4 w-4" /> {t.again}
            </button>
          </>
        )}
        <p className="mt-3 text-xs text-muted-foreground">{t.note}</p>
      </div>
    </section>
  );
}
