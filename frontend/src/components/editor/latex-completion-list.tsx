import { useEffect, useRef, type RefObject } from "react";

import { useLocale } from "@/components/locale-context";
import type { LatexCompletion } from "./use-latex-completion";

const LIST_HEIGHT = 224;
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
  const viewport = {
    width: textarea.current?.clientWidth ?? LIST_WIDTH,
    height: textarea.current?.clientHeight ?? LIST_HEIGHT,
  };
  const above = anchor.bottom + LIST_HEIGHT > viewport.height && anchor.top > viewport.height / 2;
  return (
    <ul
      id={listId}
      role="listbox"
      aria-label={locale === "vi" ? "Gợi ý hoàn thành" : "Completions"}
      className="soft-scrollbar absolute z-20 overflow-y-auto rounded-md border border-border bg-popover py-1 text-popover-foreground shadow-lg"
      style={{
        left: Math.max(0, Math.min(anchor.left, viewport.width - LIST_WIDTH - 8)),
        width: Math.min(LIST_WIDTH, viewport.width),
        maxHeight: LIST_HEIGHT,
        ...(above ? { bottom: viewport.height - anchor.top + 2 } : { top: anchor.bottom + 2 }),
      }}
      // Keep the focus (and the caret) in the editor.
      onMouseDown={(event) => event.preventDefault()}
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
              className={`block truncate text-[11px] ${i === active ? "opacity-85" : "text-muted-foreground"}`}
            >
              {item.detail}
            </span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
