import type { ReactNode, RefObject } from "react";

import type { SelectionAnchor } from "@/lib/editor-selection-anchor";

const HEIGHT = 224;

/** A list of choices under a place in the LaTeX field, or above it near the bottom of the field. */
export function LatexPopupList({
  id,
  label,
  anchor,
  width,
  textarea,
  children,
}: {
  id: string;
  label: string;
  anchor: SelectionAnchor;
  width: number;
  textarea: RefObject<HTMLTextAreaElement | null>;
  /** Its options. */
  children: ReactNode;
}) {
  const field = {
    width: textarea.current?.clientWidth ?? width,
    height: textarea.current?.clientHeight ?? HEIGHT,
  };
  const above = anchor.bottom + HEIGHT > field.height && anchor.top > field.height / 2;
  return (
    <ul
      id={id}
      role="listbox"
      aria-label={label}
      className="soft-scrollbar absolute z-20 overflow-y-auto rounded-md border border-border bg-popover py-1 text-popover-foreground shadow-lg"
      style={{
        left: Math.max(0, Math.min(anchor.left, field.width - width - 8)),
        width: Math.min(width, field.width),
        maxHeight: HEIGHT,
        ...(above ? { bottom: field.height - anchor.top + 2 } : { top: anchor.bottom + 2 }),
      }}
      // Keep the focus (and the caret) in the editor.
      onMouseDown={(event) => event.preventDefault()}
    >
      {children}
    </ul>
  );
}
