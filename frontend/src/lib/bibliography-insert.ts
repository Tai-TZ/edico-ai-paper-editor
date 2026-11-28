/**
 * Where a formatted `thebibliography` block goes in the main file, as an exact
 * `originalText → replacementText` pair for a pending edit (Human Gate: the author still sees the
 * diff and accepts or rejects it; nothing here touches the document).
 *
 * In order of preference:
 * 1. an existing `thebibliography` environment is replaced;
 * 2. a BibTeX `\bibliographystyle{…}` + `\bibliography{…}` (or a biblatex `\printbibliography`) is
 *    kept but commented out, with the block right after it — two reference lists would otherwise
 *    print, and keeping the commented line makes the switch easy to undo by hand;
 * 3. otherwise the block goes just before `\end{document}`.
 * `null` when none of these anchors exists (a fragment file with no document end).
 */
export type BibliographyEditPlan = {
  originalText: string;
  replacementText: string;
  mode: "replace_environment" | "replace_bibtex" | "append";
};

const ENVIRONMENT_RE = /\\begin\{thebibliography\}[\s\S]*?\\end\{thebibliography\}/;
const BIBTEX_RE =
  /(?:\\bibliographystyle\{[^}]*\}[ \t]*\r?\n?[ \t]*)?\\bibliography\{[^}]*\}|\\printbibliography(?:\[[^\]]*\])?/;
const END_DOCUMENT = "\\end{document}";

/** Index of the first match of `re` that is not inside a `%` comment on its own line. */
function findUncommented(content: string, re: RegExp): RegExpExecArray | null {
  const global = new RegExp(re.source, "g");
  let match: RegExpExecArray | null;
  while ((match = global.exec(content))) {
    const lineStart = content.lastIndexOf("\n", match.index) + 1;
    const before = content.slice(lineStart, match.index);
    if (!/(^|[^\\])%/.test(before)) return match;
  }
  return null;
}

function commentOut(text: string): string {
  return text
    .split(/\r?\n/)
    .map((line) => (line.trim() ? `% ${line.trim()}` : line))
    .join("\n");
}

export function planBibliographyEdit(content: string, block: string): BibliographyEditPlan | null {
  if (!block.trim()) return null;

  const env = findUncommented(content, ENVIRONMENT_RE);
  if (env) {
    return { originalText: env[0], replacementText: block, mode: "replace_environment" };
  }

  const bibtex = findUncommented(content, BIBTEX_RE);
  if (bibtex) {
    return {
      originalText: bibtex[0],
      replacementText: `${commentOut(bibtex[0])}\n${block}`,
      mode: "replace_bibtex",
    };
  }

  const end = content.lastIndexOf(END_DOCUMENT);
  if (end !== -1) {
    return {
      originalText: END_DOCUMENT,
      replacementText: `${block}\n\n${END_DOCUMENT}`,
      mode: "append",
    };
  }
  return null;
}
