/**
 * True when a key event comes from a text field other than the LaTeX editor (chat box, comment
 * composer, dialog input...) or from inside a dialog. Editor-wide shortcuts (undo, accept or reject
 * a pending AI edit) must leave those alone: Ctrl/Cmd+Enter in the chat box sends the message, it
 * must not also accept a diff.
 */
export function isOtherEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.closest('[role="dialog"], [role="alertdialog"]')) return true;
  if (target.closest(".latex-input")) return false;
  return target.isContentEditable || target.matches("input, textarea, select");
}
