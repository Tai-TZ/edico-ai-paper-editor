import { useState, type ClipboardEvent, type DragEvent, type RefObject } from "react";

import { carriesFiles, pastedFigures } from "@/lib/figure-files";
import { figurePlace } from "@/lib/figure-insert";
import { firstRowOf, lineOfRow } from "@/lib/line-rows";
import { topOfRow, type TextGeometry } from "@/lib/text-geometry";

/** Files put into the text: dropped ones, at the line they were dropped on, and pasted images. */
export type FileTarget = {
  drop: (data: DataTransfer, offset: number) => void;
  paste: (images: File[], offset: number) => void;
};

/**
 * Dropping files on the LaTeX textarea and pasting images into it. While files are dragged over it,
 * `lineTop` is where the image would go, in pixels from the top of the field.
 */
export function useFileDrop({
  textareaRef,
  getGeometry,
  target,
}: {
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  getGeometry: () => TextGeometry;
  /** Omit where nothing can be added. */
  target: FileTarget | undefined;
}) {
  const [lineTop, setLineTop] = useState<number | null>(null);

  /** The end of the line under the pointer. */
  const offsetUnder = (ta: HTMLTextAreaElement, clientY: number): number => {
    const { paddingTop, rowHeight, rows } = getGeometry();
    const y = clientY - ta.getBoundingClientRect().top - paddingTop + ta.scrollTop;
    const line = lineOfRow(rows, Math.floor(y / rowHeight));
    let end = -1;
    for (let i = 0; i <= line; i += 1) {
      end = ta.value.indexOf("\n", end + 1);
      if (end < 0) return ta.value.length;
    }
    return end;
  };

  const showPlace = (ta: HTMLTextAreaElement, offset: number) => {
    const place = figurePlace(ta.value, offset);
    if (!place) return setLineTop(null);
    const at = place.kind === "name" ? place.end : place.at;
    const geometry = getGeometry();
    const below = firstRowOf(geometry.rows, ta.value.slice(0, at).split("\n").length);
    // Below a long list the place can be out of view: then the mark stays at the edge.
    setLineTop(
      Math.max(0, Math.min(topOfRow(geometry, below) - ta.scrollTop, ta.clientHeight - 2)),
    );
  };

  const takes = (event: DragEvent) => target !== undefined && carriesFiles(event.dataTransfer);

  return {
    lineTop,
    handlers: {
      onDragOver(event: DragEvent<HTMLTextAreaElement>) {
        const ta = textareaRef.current;
        if (!ta || !takes(event)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
        showPlace(ta, offsetUnder(ta, event.clientY));
      },
      onDragLeave: () => setLineTop(null),
      onDrop(event: DragEvent<HTMLTextAreaElement>) {
        const ta = textareaRef.current;
        setLineTop(null);
        if (!ta || !takes(event)) return;
        event.preventDefault();
        target?.drop(event.dataTransfer, offsetUnder(ta, event.clientY));
      },
      onPaste(event: ClipboardEvent<HTMLTextAreaElement>) {
        const images = target ? pastedFigures(event.clipboardData) : [];
        if (!images.length) return;
        event.preventDefault();
        target?.paste(images, event.currentTarget.selectionEnd);
      },
    },
  };
}
