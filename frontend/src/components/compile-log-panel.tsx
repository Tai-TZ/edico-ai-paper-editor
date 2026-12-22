import { X } from "lucide-react";
import type { ReactNode } from "react";

import { useLocale } from "@/components/locale-context";
import { compileProblemsCopy } from "@/lib/compile-problems-i18n";

type CompileLogPanelProps = {
  title: string;
  log: string;
  open: boolean;
  onClose: () => void;
  /** The problems found in the log, shown first; the raw log is then folded below. */
  problems?: ReactNode;
  note?: string;
};

export function CompileLogPanel({
  title,
  log,
  open,
  onClose,
  problems,
  note,
}: CompileLogPanelProps) {
  const { locale } = useLocale();
  const t = compileProblemsCopy(locale);
  if (!open) return null;

  const raw = (
    <pre className="soft-scrollbar overflow-auto bg-[#1e1e1e] p-3 font-mono text-[10px] leading-relaxed text-[#d4d4d4] whitespace-pre-wrap">
      {log || t.noLog}
    </pre>
  );
  return (
    <div className="absolute inset-x-0 bottom-0 z-30 flex max-h-[60%] flex-col border-t border-border bg-card text-card-foreground shadow-lg">
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-border/60 px-3">
        <span className="text-xs font-medium">{title}</span>
        <button
          type="button"
          onClick={onClose}
          className="rounded p-1 text-muted-foreground transition hover:bg-secondary hover:text-foreground"
          aria-label={t.close}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      <div className="soft-scrollbar min-h-0 flex-1 overflow-y-auto">
        {note ? <p className="px-3 pt-2 text-[11px] text-muted-foreground">{note}</p> : null}
        {problems}
        {problems ? (
          <details>
            <summary className="cursor-pointer px-3 py-2 text-[11px] text-muted-foreground">
              {t.rawLog}
            </summary>
            {raw}
          </details>
        ) : (
          raw
        )}
      </div>
    </div>
  );
}
