import { useEffect, useRef, type RefObject } from "react";

import { useLocale } from "@/components/locale-context";
import { LatexPopupList } from "./latex-popup-list";
import type { LatexCompletion } from "./use-latex-completion";

const LIST_WIDTH = 320;

/** The completion list, under the name being typed (above it near the bottom of the editor). */
export function LatexCompletionList({
  completion,
  textarea,
}: {
  completion: LatexCompletion;
  textarea: RefObject<HTMLTextAreaElement | null>;
}) {
  const { locale } = useLocale();
  const activeRef = useRef<HTMLLIElement>(null);
  const { open, listId, pick } = completion;
  const active = open?.active;
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: "nearest" });
  }, [active]);
  if (!open) return null;

  const { anchor, items } = open;
  return (
    <LatexPopupList
      id={listId}
      label={locale === "vi" ? "Gợi ý hoàn thành" : "Completions"}
      anchor={anchor}
      width={LIST_WIDTH}
      textarea={textarea}
    >
      {items.map((item, i) => (
        <li
          key={item.value}
          id={`${listId}-${i}`}
          ref={i === active ? activeRef : undefined}
          role="option"
          aria-selected={i === active}
          className={`cursor-pointer px-2.5 py-1 ${i === active ? "bg-accent text-accent-foreground" : "hover:bg-accent/50"}`}
          onClick={() => pick(item)}
        >
          <span className="block truncate font-mono text-xs">{item.label}</span>
          {item.detail ? (
            <span
              className={`block truncate text-xs ${i === active ? "opacity-85" : "text-muted-foreground"}`}
            >
              {item.detail}
            </span>
          ) : null}
        </li>
      ))}
    </LatexPopupList>
  );
}
