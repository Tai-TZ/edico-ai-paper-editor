import { useLocale } from "@/components/locale-context";
import { editorCopy } from "@/lib/editor-i18n";
import type { SaveState } from "../state/useContentSaves";

const TONE: Record<SaveState, { dot: string; text: string }> = {
  saved: { dot: "bg-chart-2", text: "" },
  saving: { dot: "bg-muted-foreground", text: "" },
  unsaved: { dot: "bg-amber-500", text: "text-foreground" },
  retrying: { dot: "bg-destructive", text: "font-semibold text-destructive" },
  failed: { dot: "bg-destructive", text: "font-semibold text-destructive" },
};

/** Whether the text has reached the server, with a way to send it when it has not. */
export function SaveStatus({ state, onSave }: { state: SaveState; onSave: () => void }) {
  const { locale } = useLocale();
  const t = editorCopy(locale).statusBar;
  const waitsForTheWriter = state !== "saved" && state !== "saving";
  return (
    <span className="flex items-center gap-1.5">
      <span className={`h-1.5 w-1.5 rounded-full ${TONE[state].dot}`} aria-hidden />
      <span className={TONE[state].text}>{t.saveState[state]}</span>
      {waitsForTheWriter ? (
        <button
          type="button"
          onClick={onSave}
          className="ml-1 font-semibold text-foreground underline underline-offset-2 hover:text-primary"
        >
          {t.saveNow}
        </button>
      ) : null}
    </span>
  );
}
