import {
  useCallback,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type RefObject,
} from "react";

import { getSelectionAnchor, type SelectionAnchor } from "@/lib/editor-selection-anchor";
import {
  applyCompletion,
  completionContext,
  completionItems,
  createCompletionIndex,
  type CompletionContext,
  type CompletionItem,
  type CompletionSource,
} from "@/lib/latex-completion";
import type { TextGeometry } from "@/lib/text-geometry";

type OpenList = {
  context: CompletionContext;
  items: CompletionItem[];
  active: number;
  caret: number;
  anchor: SelectionAnchor;
};

/**
 * Completion for the LaTeX textarea: the list opens while a citation key, label, command,
 * environment or file name is being typed (or with Ctrl+Space); Enter or Tab puts it in.
 * `getSource` is only called when there is something to complete, so plain typing costs nothing.
 */
export function useLatexCompletion({
  textareaRef,
  text,
  getGeometry,
  onChange,
  getSource,
}: {
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  text: string;
  /** To place the list under what is being typed. */
  getGeometry: () => TextGeometry;
  onChange: (next: string) => void;
  getSource: (() => CompletionSource) | undefined;
}) {
  const listId = useId();
  const [index] = useState(createCompletionIndex);
  const [open, setOpen] = useState<OpenList | null>(null);
  const pendingCaretRef = useRef<{ caret: number; reopen: boolean } | null>(null);

  const close = useCallback(() => setOpen(null), []);

  /** Open, update or close the list for what is around the caret now. */
  const refresh = useCallback(() => {
    const ta = textareaRef.current;
    const caret = ta?.selectionStart ?? 0;
    const context =
      ta && getSource && caret === ta.selectionEnd ? completionContext(ta.value, caret) : null;
    const items =
      ta && context && getSource ? completionItems(context, ta.value, getSource(), index) : [];
    setOpen(
      ta && context && items.length
        ? {
            context,
            items,
            active: 0,
            caret,
            anchor: getSelectionAnchor(ta, context.start, getGeometry()),
          }
        : null,
    );
  }, [textareaRef, getSource, index, getGeometry]);

  // The caret can only be placed once React has written the completed text into the textarea.
  useLayoutEffect(() => {
    const pending = pendingCaretRef.current;
    const ta = textareaRef.current;
    if (!pending || !ta) return;
    pendingCaretRef.current = null;
    ta.focus({ preventScroll: true });
    ta.setSelectionRange(pending.caret, pending.caret);
    if (pending.reopen) refresh();
  }, [text, textareaRef, refresh]);

  const pick = (item: CompletionItem) => {
    if (!open) return;
    const edit = applyCompletion(text, open.context, item);
    pendingCaretRef.current = edit;
    setOpen(null);
    onChange(edit.text);
  };

  /** Handles the list's keys; true when the key was used and the editor must ignore it. */
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): boolean => {
    if (event.nativeEvent.isComposing) return false;
    if (event.ctrlKey && event.code === "Space") {
      event.preventDefault();
      refresh();
      return true;
    }
    if (!open || event.ctrlKey || event.metaKey || event.altKey) return false;
    const { items, active } = open;
    switch (event.key) {
      case "ArrowDown":
      case "ArrowUp": {
        const step = event.key === "ArrowDown" ? 1 : -1;
        setOpen({ ...open, active: (active + step + items.length) % items.length });
        break;
      }
      case "Enter":
      case "Tab":
        if (event.shiftKey) return false;
        pick(items[active]!);
        break;
      case "Escape":
        close();
        break;
      default:
        return false;
    }
    event.preventDefault();
    event.stopPropagation();
    return true;
  };

  /** The caret moved without typing (click, arrow keys): the list no longer applies. */
  const onCaretMove = () => {
    if (open && textareaRef.current?.selectionStart !== open.caret) close();
  };

  /** Keep the list on its line while the editor scrolls. */
  const reposition = () => {
    const ta = textareaRef.current;
    if (open && ta) {
      setOpen({ ...open, anchor: getSelectionAnchor(ta, open.context.start, getGeometry()) });
    }
  };

  return { listId, open, refresh, close, pick, onKeyDown, onCaretMove, reposition };
}

export type LatexCompletion = ReturnType<typeof useLatexCompletion>;
