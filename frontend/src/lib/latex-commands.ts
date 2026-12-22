/**
 * LaTeX vocabulary shared by the editor's completion list and the compile-error hints: common
 * commands and environments, and the package that provides those the kernel does not.
 * In a snippet, `$0` is where the caret goes.
 */

export type LatexCommand = { name: string; snippet?: string };

const withArgument = (...names: string[]): LatexCommand[] =>
  names.map((name) => ({ name, snippet: `\\${name}{$0}` }));
const plain = (...names: string[]): LatexCommand[] => names.map((name) => ({ name }));

/** Most used first: the order breaks ties in the completion list. */
export const LATEX_COMMANDS: readonly LatexCommand[] = [
  ...withArgument("cite", "ref", "begin", "end", "section", "subsection", "textbf", "emph"),
  ...plain("item"),
  ...withArgument("label", "citep", "citet", "eqref", "caption", "textit", "footnote"),
  { name: "includegraphics", snippet: "\\includegraphics[width=\\linewidth]{$0}" },
  { name: "frac", snippet: "\\frac{$0}{}" },
  ...withArgument("subsubsection", "paragraph", "chapter", "input", "include", "usepackage"),
  ...withArgument("sqrt", "mathbf", "mathbb", "mathcal", "mathrm", "text", "hat", "bar", "tilde"),
  ...withArgument("texttt", "textsc", "underline", "url", "cref", "Cref", "autoref", "pageref"),
  { name: "href", snippet: "\\href{$0}{}" },
  ...plain("alpha", "beta", "gamma", "delta", "epsilon", "varepsilon", "zeta", "eta", "theta"),
  ...plain("lambda", "mu", "nu", "xi", "pi", "rho", "sigma", "tau", "phi", "varphi", "chi", "psi"),
  ...plain("omega", "Gamma", "Delta", "Theta", "Lambda", "Sigma", "Phi", "Psi", "Omega", "iota"),
  ...plain("kappa", "sum", "prod", "int", "infty", "partial", "nabla", "times", "cdot", "pm"),
  ...plain("leq", "geq", "neq", "approx", "equiv", "sim", "propto", "ll", "gg", "in", "notin"),
  ...plain("subset", "subseteq", "cup", "cap", "forall", "exists", "rightarrow", "leftarrow"),
  ...plain("Rightarrow", "Leftrightarrow", "mapsto", "to", "ldots", "cdots", "dots", "quad"),
  ...plain("qquad", "left", "right", "log", "ln", "exp", "sin", "cos", "tan", "min", "max"),
  ...plain("argmin", "argmax", "lim", "sup", "inf", "centering", "maketitle", "tableofcontents"),
  ...plain("hline", "toprule", "midrule", "bottomrule", "newline", "newpage", "clearpage"),
  ...plain("noindent", "linewidth", "textwidth", "columnwidth", "small", "footnotesize", "large"),
  ...withArgument("title", "author", "date", "bibliography", "bibliographystyle", "nocite"),
  ...withArgument("documentclass", "addbibresource", "parencite", "textcite", "autocite"),
  ...withArgument("vspace", "hspace", "textcolor", "mbox", "operatorname", "overline", "vec"),
  { name: "multicolumn", snippet: "\\multicolumn{$0}{c}{}" },
  { name: "multirow", snippet: "\\multirow{$0}{*}{}" },
  { name: "newcommand", snippet: "\\newcommand{$0}{}" },
  ...withArgument("num", "si", "SI", "qty", "unit", "subref", "nameref", "thanks", "appendix"),
];

export type LatexEnvironment = {
  name: string;
  /** Text between \begin and \end; `$0` is the caret. Default: one empty line. */
  body?: string;
  /** What follows `\begin{name}` on the same line (column spec, placement). */
  options?: string;
};

export const LATEX_ENVIRONMENTS: readonly LatexEnvironment[] = [
  { name: "equation" },
  { name: "itemize", body: "\\item $0" },
  { name: "enumerate", body: "\\item $0" },
  {
    name: "figure",
    options: "[t]",
    body: "\\centering\n\\includegraphics[width=\\linewidth]{$0}\n\\caption{}\n\\label{fig:}",
  },
  {
    name: "table",
    options: "[t]",
    body: "\\centering\n\\caption{$0}\n\\label{tab:}",
  },
  { name: "tabular", options: "{lcc}" },
  { name: "align" },
  { name: "align*" },
  { name: "equation*" },
  { name: "abstract" },
  { name: "center" },
  { name: "description", body: "\\item[$0] " },
  { name: "figure*" },
  { name: "table*" },
  { name: "quote" },
  { name: "verbatim" },
  { name: "gather" },
  { name: "multline" },
  { name: "split" },
  { name: "cases" },
  { name: "matrix" },
  { name: "bmatrix" },
  { name: "pmatrix" },
  { name: "theorem" },
  { name: "lemma" },
  { name: "proof" },
  { name: "definition" },
  { name: "algorithm" },
  { name: "algorithmic" },
  { name: "lstlisting" },
  { name: "subfigure", options: "{0.48\\linewidth}" },
  { name: "minipage", options: "{0.48\\linewidth}" },
  { name: "tikzpicture" },
  { name: "document" },
  { name: "appendices" },
];

const providedBy = (pkg: string, ...names: string[]): [string, string][] =>
  names.map((name) => [name, pkg]);

/** Command (no backslash) → the package to load for it. */
export const COMMAND_PACKAGES: ReadonlyMap<string, string> = new Map([
  ...providedBy("graphicx", "includegraphics", "resizebox", "rotatebox", "scalebox"),
  ...providedBy("booktabs", "toprule", "midrule", "bottomrule", "cmidrule", "addlinespace"),
  ...providedBy("hyperref", "href", "autoref", "nameref", "hypersetup"),
  ...providedBy("url", "url"),
  ...providedBy("natbib", "citep", "citet", "citealp", "citealt", "citeauthor", "citeyear"),
  ...providedBy("biblatex", "parencite", "textcite", "autocite", "addbibresource"),
  ...providedBy("biblatex", "printbibliography"),
  ...providedBy("amsmath", "eqref", "text", "dfrac", "tfrac", "binom", "operatorname"),
  ...providedBy("amsmath", "DeclareMathOperator", "boldsymbol", "intertext", "tag"),
  ...providedBy("amssymb", "mathbb", "mathfrak", "lesssim", "gtrsim", "varnothing", "checkmark"),
  ...providedBy("multirow", "multirow"),
  ...providedBy("xcolor", "textcolor", "color", "definecolor", "colorbox", "rowcolor"),
  ...providedBy("cleveref", "cref", "Cref"),
  ...providedBy("siunitx", "SI", "si", "num", "qty", "unit", "ang"),
  ...providedBy("subcaption", "subcaptionbox", "subref"),
  ...providedBy("caption", "captionof", "captionsetup"),
  ...providedBy("enumitem", "setlist"),
  ...providedBy("listings", "lstinputlisting", "lstset", "lstinline"),
  ...providedBy("tikz", "tikz", "usetikzlibrary"),
  ...providedBy("bm", "bm"),
  ...providedBy("algpseudocode", "State", "Require", "Ensure", "Procedure", "EndProcedure"),
  ...providedBy("ulem", "sout", "uline"),
  ...providedBy("todonotes", "todo"),
  ...providedBy("lipsum", "lipsum"),
]);

/** Environment → the package to load for it. */
export const ENVIRONMENT_PACKAGES: ReadonlyMap<string, string> = new Map([
  ...providedBy("amsmath", "align", "align*", "gather", "gather*", "multline", "multline*"),
  ...providedBy("amsmath", "split", "cases", "matrix", "bmatrix", "pmatrix", "vmatrix"),
  ...providedBy("amsmath", "equation*", "aligned", "subequations", "alignat", "alignat*"),
  ...providedBy("amsthm", "proof"),
  ...providedBy("algorithm", "algorithm"),
  ...providedBy("algpseudocode", "algorithmic"),
  ...providedBy("listings", "lstlisting"),
  ...providedBy("subcaption", "subfigure", "subtable"),
  ...providedBy("tikz", "tikzpicture"),
  ...providedBy("tabularx", "tabularx"),
  ...providedBy("longtable", "longtable"),
  ...providedBy("appendix", "appendices"),
  ...providedBy("multicol", "multicols"),
  ...providedBy("wrapfig", "wrapfigure"),
]);

/** Edit distance with adjacent swaps, given up (returns `max + 1`) once it must exceed `max`. */
function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let beforeLast: number[] = [];
  let last = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let best = Math.min(last[j]! + 1, row[j - 1]! + 1, last[j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        best = Math.min(best, beforeLast[j - 2]! + 1);
      }
      row.push(best);
    }
    if (Math.min(...row) > max) return max + 1;
    beforeLast = last;
    last = row;
  }
  return last[b.length]!;
}

/** The known command a misspelled one most likely meant ("sectoin" → "section"), or null. */
export function closestCommand(name: string): string | null {
  if (name.length < 4 || name.length > 30) return null;
  const max = name.length >= 7 ? 2 : 1;
  let best: string | null = null;
  let bestDistance = max + 1;
  for (const { name: known } of LATEX_COMMANDS) {
    if (known.length < 4) continue;
    const distance = editDistance(name, known, bestDistance - 1);
    if (distance > 0 && distance < bestDistance) {
      best = known;
      bestDistance = distance;
    }
  }
  return best;
}
