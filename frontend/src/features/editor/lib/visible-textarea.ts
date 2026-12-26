/**
 * The LaTeX textarea the user sees. Desktop and phone layouts each mount one and hide the other
 * with CSS, so the first one in the document is not always it.
 */
export function visibleLatexTextarea(): HTMLTextAreaElement | null {
  for (const ta of document.querySelectorAll<HTMLTextAreaElement>("textarea.latex-input")) {
    if (ta.offsetParent) return ta;
  }
  return null;
}
