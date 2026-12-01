import { useId, useMemo, useState } from "react";

import { useLocale } from "@/components/locale-context";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  MAX_TABLE_COLS,
  MAX_TABLE_ROWS,
  buildLatexTable,
  parseDelimited,
  suggestTableLabel,
} from "@/lib/latex-table";
import { tableCopy } from "@/lib/table-i18n";

export type InsertTableRequest = {
  latex: string;
  rows: number;
  cols: number;
  booktabs: boolean;
};

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Queue the table as a pending edit; false keeps the dialog open (nowhere to put it). */
  onInsert: (request: InsertTableRequest) => boolean;
};

const fieldClass =
  "w-full rounded border border-border/70 bg-background px-2 py-1.5 text-xs leading-relaxed";

/** Paste spreadsheet cells, set a caption, preview the LaTeX, insert it behind Accept/Reject. */
export function InsertTableDialog({ open, onOpenChange, onInsert }: Props) {
  const { locale } = useLocale();
  const t = tableCopy(locale);
  const ids = useId();
  const [raw, setRaw] = useState("");
  const [header, setHeader] = useState(true);
  const [booktabs, setBooktabs] = useState(true);
  const [escape, setEscape] = useState(true);
  const [caption, setCaption] = useState("");
  const [label, setLabel] = useState<string | null>(null);

  const parsed = useMemo(() => parseDelimited(raw), [raw]);
  const rows = parsed.rows.length;
  const cols = parsed.rows[0]?.length ?? 0;
  const effectiveLabel = label ?? (caption.trim() ? suggestTableLabel(caption) : "");
  const latex = useMemo(
    () =>
      buildLatexTable(parsed.rows, { header, booktabs, escape, caption, label: effectiveLabel }),
    [parsed.rows, header, booktabs, escape, caption, effectiveLabel],
  );

  const reset = () => {
    setRaw("");
    setCaption("");
    setLabel(null);
  };

  const submit = () => {
    if (!latex) return;
    if (onInsert({ latex, rows, cols, booktabs })) {
      reset();
      onOpenChange(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t.title}</DialogTitle>
          <DialogDescription>{t.description}</DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="space-y-1">
            <label htmlFor={`${ids}-cells`} className="text-xs font-medium">
              {t.pasteLabel}
            </label>
            <textarea
              id={`${ids}-cells`}
              className={`${fieldClass} min-h-28 font-mono`}
              value={raw}
              onChange={(e) => setRaw(e.target.value)}
              placeholder={t.pastePlaceholder}
              spellCheck={false}
              autoFocus
            />
            {rows ? (
              <p className="text-[11px] text-muted-foreground" aria-live="polite">
                {t.size(rows, cols)}
                {parsed.truncated ? ` ${t.truncated(MAX_TABLE_ROWS, MAX_TABLE_COLS)}` : ""}
              </p>
            ) : null}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label htmlFor={`${ids}-caption`} className="text-xs font-medium">
                {t.caption}
              </label>
              <input
                id={`${ids}-caption`}
                className={fieldClass}
                value={caption}
                maxLength={300}
                onChange={(e) => setCaption(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor={`${ids}-label`} className="text-xs font-medium">
                {t.label}
              </label>
              <input
                id={`${ids}-label`}
                className={`${fieldClass} font-mono`}
                value={effectiveLabel}
                maxLength={80}
                onChange={(e) => setLabel(e.target.value)}
              />
            </div>
          </div>

          <fieldset className="space-y-1.5 text-xs">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={header}
                onChange={(e) => setHeader(e.target.checked)}
              />
              {t.header}
            </label>
            <label className="flex items-start gap-2">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={booktabs}
                onChange={(e) => setBooktabs(e.target.checked)}
              />
              <span>
                {t.booktabs}
                <span className="block text-[11px] text-muted-foreground">{t.booktabsHint}</span>
              </span>
            </label>
            <label className="flex items-start gap-2">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={escape}
                onChange={(e) => setEscape(e.target.checked)}
              />
              <span>
                {t.escape}
                <span className="block text-[11px] text-muted-foreground">{t.escapeHint}</span>
              </span>
            </label>
          </fieldset>

          <div className="space-y-1">
            <p className="text-xs font-medium">{t.preview}</p>
            <pre className="max-h-56 overflow-auto rounded border border-border/70 bg-secondary/40 p-2 font-mono text-[11px] leading-relaxed">
              {latex || t.empty}
            </pre>
          </div>
        </div>

        <DialogFooter>
          <button
            type="button"
            className="rounded px-3 py-1.5 text-xs text-muted-foreground transition hover:bg-secondary hover:text-foreground"
            onClick={() => onOpenChange(false)}
          >
            {t.cancel}
          </button>
          <button
            type="button"
            className="rounded bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground transition hover:bg-primary/90 disabled:opacity-50"
            disabled={!latex}
            onClick={submit}
          >
            {t.insert}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
