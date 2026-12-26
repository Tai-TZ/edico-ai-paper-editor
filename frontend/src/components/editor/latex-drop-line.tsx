import { useLocale } from "@/components/locale-context";
import { figuresCopy } from "@/lib/figures-i18n";

/** Where a file dragged over the text will go. */
export function LatexDropLine({ top }: { top: number }) {
  const { locale } = useLocale();
  return (
    <div className="latex-drop-line" style={{ top }}>
      <span className="latex-drop-line-label">{figuresCopy(locale).dropHere}</span>
    </div>
  );
}
