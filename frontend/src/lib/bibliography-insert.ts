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

// Bounded quantifiers only: whitespace around the line break and the braced arguments are capped
// so no run of spaces or letters can be split two ways (keeps matching linear on any input).
const BIBTEX_RE =
  /(?:\\bibliographystyle\{[^}\n]{0,200}\}[ \t]{0,40}(?:\r?\n)?[ \t]{0,40})?\\bibliography\{[^}\n]{0,500}\}|\\printbibliography(?:\[[^\]\n]{0,200}\])?/;
const ENV_BEGIN = "\\begin{thebibliography}";
const ENV_END = "\\end{thebibliography}";
const END_DOCUMENT = "\\end{document}";

/** Index of the first match of `re` that is not inside a `%` comment on its own line. */
function findUncommented(content: string, re: RegExp): RegExpExecArray | null {
  const global = new RegExp(re.source, "g");
  let match: RegExpExecArray | null;
  while ((match = global.exec(content))) {
    if (!isCommentedAt(content, match.index)) return match;
  }
  return null;
}

function isCommentedAt(content: string, index: number): boolean {
  const lineStart = content.lastIndexOf("\n", index) + 1;
  return /(^|[^\\])%/.test(content.slice(lineStart, index));
}

/** The first uncommented `thebibliography` environment, found with indexOf (no regex backtracking). */
function findUncommentedEnvironment(content: string): string | null {
  let from = 0;
  for (;;) {
    const start = content.indexOf(ENV_BEGIN, from);
    if (start === -1) return null;
    from = start + ENV_BEGIN.length;
    if (isCommentedAt(content, start)) continue;
    const end = content.indexOf(ENV_END, from);
    if (end === -1) return null;
    return content.slice(start, end + ENV_END.length);
  }
}

function commentOut(text: string): string {
  return text
    .split(/\r?\n/)
    .map((line) => (line.trim() ? `% ${line.trim()}` : line))
    .join("\n");
}

export function planBibliographyEdit(content: string, block: string): BibliographyEditPlan | null {
  if (!block.trim()) return null;

  const env = findUncommentedEnvironment(content);
  if (env) {
    return { originalText: env, replacementText: block, mode: "replace_environment" };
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
