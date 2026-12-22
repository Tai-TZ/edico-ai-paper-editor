import { CircleAlert, TriangleAlert } from "lucide-react";

import { useLocale } from "@/components/locale-context";
import type { CompileProblem } from "@/lib/compile-problems";
import { compileProblemsCopy, problemHint } from "@/lib/compile-problems-i18n";

/** What went wrong in the last compile, each with an explanation and a way to its line. */
export function CompileProblemList({
  problems,
  canOpen,
  onOpen,
}: {
  problems: CompileProblem[];
  canOpen: (problem: CompileProblem) => boolean;
  onOpen: (problem: CompileProblem) => void;
}) {
  const { locale } = useLocale();
  const t = compileProblemsCopy(locale);
  return (
    <ul className="divide-y divide-border/60 text-left text-xs">
      {problems.map((problem, i) => {
        const hint = problemHint(problem, t);
        const place = t.place(problem.file, problem.line);
        const Icon = problem.severity === "error" ? CircleAlert : TriangleAlert;
        return (
          <li key={i} className="flex gap-2 px-3 py-2">
            <Icon
              aria-hidden
              className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${problem.severity === "error" ? "text-destructive" : "text-amber-600 dark:text-amber-400"}`}
            />
            <div className="min-w-0 flex-1 space-y-0.5">
              <p className="break-words font-medium text-foreground">{hint ?? problem.message}</p>
              {hint ? (
                <p className="break-words font-mono text-[11px] text-muted-foreground">
                  {problem.message}
                </p>
              ) : null}
              {canOpen(problem) ? (
                <button
                  type="button"
                  title={t.goTo}
                  className="font-mono text-[11px] text-primary underline-offset-2 hover:underline"
                  onClick={() => onOpen(problem)}
                >
                  {place}
                </button>
              ) : place ? (
                <p className="font-mono text-[11px] text-muted-foreground">{place}</p>
              ) : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
