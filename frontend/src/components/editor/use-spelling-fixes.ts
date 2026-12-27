import { useId, useRef, useState, type KeyboardEvent, type RefObject } from "react";

import { getSelectionAnchor, type SelectionAnchor } from "@/lib/editor-selection-anchor";
import type { TextState } from "@/lib/latex-typing";
import {
  markAt,
  nextMark,
  offsetOf,
  placeOf,
  type Spelling,
  type SpellingMarks,
} from "@/lib/spelling/lines";
import type { LineMisspelling } from "@/lib/spelling/messages";
import { addSpellingWord } from "@/lib/spelling/preferences";
import type { TextGeometry } from "@/lib/text-geometry";

type OpenList = {
  /** The text it was opened for. */
  latex: string;
  word: string;
  start: number;
  end: number;
  /** What it may have been meant to be. After them comes the choice to accept the word. */
  words: string[];
  /** Null when opened with the mouse: then the keys go on moving the caret. */
  active: number | null;
  caret: number;
  anchor: SelectionAnchor;
};

/** The list of corrections, for the misspelled word that is clicked or gone to with the keyboard. */
export function useSpellingFixes({
  textareaRef,
  latex,
  getGeometry,
  spelling,
  marks,
  write,
}: {
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  latex: string;
  /** To place the list under the word. */
  getGeometry: () => TextGeometry;
  spelling: Spelling | null;
  /** The misspellings in the text as it is now. */
  marks: SpellingMarks["byLine"];
  write: (next: TextState) => void;
}) {
  const listId = useId();
  const [list, setList] = useState<OpenList | null>(null);
  const open = list?.latex === latex ? list : null;
  /** Counts up when a list is asked for or closed: an answer that comes later is not shown. */
  const askedRef = useRef(0);

  const close = () => {
    askedRef.current += 1;
    setList(null);
  };

  const show = async (mark: LineMisspelling, byKeys: boolean) => {
    const ta = textareaRef.current;
    if (!ta || !spelling) return;
    close();
    const asked = askedRef.current;
    const start = offsetOf(ta.value, { line: mark.line, column: mark.start });
    const end = start + mark.end - mark.start;
    const word = ta.value.slice(start, end);
    const words = await spelling.suggest(word, mark.vietnamese);
    if (askedRef.current !== asked) return;
    setList({
      latex,
      word,
      start,
      end,
      words,
      active: byKeys ? 0 : null,
      caret: ta.selectionStart,
      anchor: getSelectionAnchor(ta, start, getGeometry()),
    });
  };

  /** The person clicked in the text. */
  const onClick = () => {
    const ta = textareaRef.current;
    if (!ta || ta.selectionStart !== ta.selectionEnd) return;
    const mark = markAt(marks, placeOf(ta.value, ta.selectionStart));
    if (mark) void show(mark, false);
    else close();
  };

  /** Goes to the next misspelled word; false when there is none. */
  const showNext = (moveCaret: (offset: number) => void): boolean => {
    const ta = textareaRef.current;
    const mark = ta && nextMark(marks, placeOf(ta.value, ta.selectionEnd));
    if (!mark) return false;
    moveCaret(offsetOf(ta.value, { line: mark.line, column: mark.end }));
    void show(mark, true);
    return true;
  };

  const pick = (choice: number) => {
    const ta = textareaRef.current;
    if (!open || !ta) return;
    const { word, words, start, end } = open;
    close();
    const replacement = words[choice];
    if (replacement === undefined) {
      addSpellingWord(word);
      return;
    }
    const caret = start + replacement.length;
    const text = ta.value.slice(0, start) + replacement + ta.value.slice(end);
    write({ text, start: caret, end: caret });
  };

  /** Handles the list's keys; true when the key was used and the editor must ignore it. */
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): boolean => {
    if (!open || event.nativeEvent.isComposing) return false;
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return false;
    const { active, words } = open;
    if (event.key === "Escape") close();
    else if (active === null) return false;
    else if (event.key === "Enter" || event.key === "Tab") pick(active);
    else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      const [step, count] = [event.key === "ArrowDown" ? 1 : -1, words.length + 1];
      setList({ ...open, active: (active + step + count) % count });
    } else return false;
    event.preventDefault();
    event.stopPropagation();
    return true;
  };

  /** The caret moved: the list no longer applies. */
  const onCaretMove = () => {
    if (open && textareaRef.current?.selectionStart !== open.caret) close();
  };

  /** Keep the list at its word while the editor scrolls. */
  const reposition = () => {
    const ta = textareaRef.current;
    if (open && ta) {
      setList({ ...open, anchor: getSelectionAnchor(ta, open.start, getGeometry()) });
    }
  };

  return { listId, open, close, pick, onClick, showNext, onKeyDown, onCaretMove, reposition };
}

export type SpellingFixes = ReturnType<typeof useSpellingFixes>;
