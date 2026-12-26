/** The LaTeX textarea on screen; none while an image or, on a phone, another tab is open. */
export function visibleLatexTextarea(): HTMLTextAreaElement | null {
  return document.querySelector<HTMLTextAreaElement>("textarea.latex-input");
}
