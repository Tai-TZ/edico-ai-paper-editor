import { BookCheck } from "lucide-react";
import { useEffect, useRef, type RefObject } from "react";

import { useLocale } from "@/components/locale-context";
import { spellingCopy } from "@/lib/spelling-i18n";
import { LatexPopupList } from "./latex-popup-list";
import type { SpellingFixes } from "./use-spelling-fixes";

const LIST_WIDTH = 288;

/** What a misspelled word was meant to be, and the word itself for those who know better. */
export function LatexSpellingList({
  fixes,
  textarea,
}: {
  fixes: SpellingFixes;
  textarea: RefObject<HTMLTextAreaElement | null>;
}) {
  const { locale } = useLocale();
  const activeRef = useRef<HTMLLIElement>(null);
  const { open, listId, pick } = fixes;
  const active = open?.active;
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: "nearest" });
  }, [active]);
  if (!open) return null;

  const t = spellingCopy(locale);
  const { word, words, anchor } = open;
  const option = (i: number) => ({
    id: `${listId}-${i}`,
    ref: i === active ? activeRef : undefined,
    role: "option",
    "aria-selected": i === active,
    onClick: () => pick(i),
    className: `flex cursor-pointer items-center gap-2 px-3 font-sans-ui py-1.5 text-sm pointer-coarse:py-2.5 ${
      i === active ? "bg-accent text-accent-foreground" : "hover:bg-accent/50"
    }`,
  });
  return (
    <LatexPopupList
      id={listId}
      label={t.fixesFor(word)}
      anchor={anchor}
      width={LIST_WIDTH}
      textarea={textarea}
    >
      {words.map((one, i) => (
        <li key={one} {...option(i)}>
          <span className="min-w-0 break-words font-medium">{one}</span>
        </li>
      ))}
      {words.length ? null : (
        <li role="presentation" className="px-3 py-1.5 font-sans-ui text-sm text-muted-foreground">
          {t.noFixes}
        </li>
      )}
      <li role="presentation" className="my-1 border-t border-border" />
      <li {...option(words.length)}>
        <BookCheck aria-hidden className="size-4 shrink-0 opacity-70" />
        <span className="min-w-0 break-words">{t.accept(word)}</span>
      </li>
    </LatexPopupList>
  );
}
