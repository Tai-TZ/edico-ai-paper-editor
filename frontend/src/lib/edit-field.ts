import { minimalEdit } from "@/lib/collab/text-diff";

/** Typing many lines at once is slower than a new value: seconds for hundreds of pages. */
const MAX_TYPED = 2000;

/**
 * Makes the field hold `next`, the way typing does: the browser lays out only what changed,
 * which in a long paper takes a third of the time of a new value, and sends the usual `input`
 * event. `execCommand` is deprecated without a successor; where it does nothing, `setText` has to
 * write the text. Neither the selection nor the scroll position is right yet afterwards.
 */
export function editField(
  field: HTMLTextAreaElement,
  next: string,
  setText: (text: string) => void,
): void {
  const edit = minimalEdit(field.value, next);
  if (!edit) return;
  const { index, deleteCount, insert } = edit;
  if (insert.length + deleteCount <= MAX_TYPED) {
    field.setSelectionRange(index, index + deleteCount);
    if (insert) document.execCommand("insertText", false, insert);
    else document.execCommand("delete");
  }
  if (field.value !== next) setText(next);
}
