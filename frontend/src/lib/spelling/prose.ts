/** The words of a LaTeX source that a reader will see: no commands, formulas, keys or code. */

export type ProseWord = {
  text: string;
  start: number;
  end: number;
  /** The first word of a sentence, a heading or an item: its capital letter says nothing. */
  first: boolean;
  /** Part of a word with a hyphen: `pre` in `pre-trained`. */
  joined: boolean;
};

const SILENT_ENVIRONMENTS = new Set([
  ...["equation", "align", "alignat", "aligned", "gather", "multline", "flalign", "eqnarray"],
  ...["displaymath", "math", "dmath", "split", "array", "cases", "matrix", "pmatrix", "bmatrix"],
  ...["tikzpicture", "pgfpicture", "axis", "forest", "picture", "circuitikz"],
  ...["verbatim", "Verbatim", "BVerbatim", "lstlisting", "minted", "alltt", "comment"],
  ...["algorithm", "algorithm2e", "algorithmic", "algorithmicx", "filecontents", "CCSXML"],
  ...["thebibliography", "otherlanguage"],
]);

/** Commands whose arguments nobody reads as text, or how many of the first ones are so. */
const SILENT_ARGUMENTS = new Map<string, number>([
  ...(`label includegraphics input include subfile bibliography bibliographystyle addbibresource
    printbibliography usepackage RequirePackage documentclass graphicspath hspace vspace url path
    nolinkurl pagestyle thispagestyle pagenumbering date author affil affiliation email address
    institute inst orcid orcidlink corref cortext ead fnref tnoteref thanks begin end setlength
    addtolength setcounter addtocounter stepcounter newtheorem theoremstyle DeclareMathOperator
    definecolor colorlet hypersetup lstset lstinputlisting lstdefinestyle lstdefinelanguage tikzset
    pgfplotsset usetikzlibrary geometry selectlanguage foreignlanguage newacronym newglossaryentry
    SI si num qty unit ang ce cline cmidrule rule texttt code ensuremath color fontsize fontfamily
    linespread hyphenation inputminted tikz markboth markright acmDOI acmISBN ccsdesc received
    phantom vphantom hphantom operatorname mathrm mathbf bibitem index glossary PassOptionsToPackage
    setstretch titleformat titlespacing fancyhead fancyfoot lhead rhead chead lfoot rfoot cfoot`
    .trim()
    .split(/\s+/)
    .map((name) => [name, Infinity]) as [string, number][]),
  ...(["textcolor", "colorbox", "href", "parbox", "scalebox", "raisebox", "rotatebox"].map(
    (name) => [name, 1],
  ) as [string, number][]),
  ["captionof", 1],
  ["fcolorbox", 2],
  ["multicolumn", 2],
  ["multirow", 2],
  ["resizebox", 2],
]);
/** `\citep`, `\autoref`, `\acrshort`, `\glspl`: a whole family each. */
const SILENT_FAMILY = /cite|^(?!h)[a-zA-Z]*ref$|^(?:ac|acr|gls|Ac|Acr|Gls)[a-z]*$/;

/** Their argument is text even when it is one word. Of a command not known here, only a phrase is. */
const TEXT_COMMANDS = new Set(
  `title subtitle part chapter section subsection subsubsection paragraph subparagraph caption
  textbf textit textsl textsc textrm textsf textmd textup textnormal emph underline uline footnote
  footnotetext mbox hbox fbox makebox framebox text enquote abstract keywords item textcolor
  colorbox href parbox scalebox raisebox rotatebox captionof fcolorbox multicolumn multirow
  resizebox MakeUppercase centerline subcaption subfloat frametitle framesubtitle titlerunning`
    .trim()
    .split(/\s+/),
);
const HEADINGS = new Set(
  `title subtitle part chapter section subsection subsubsection paragraph subparagraph
  caption captionof frametitle framesubtitle titlerunning item`
    .trim()
    .split(/\s+/),
);

const DEFINITIONS =
  /^(?:(?:re)?new(?:command|environment)|provide(?:command)|Declare(?:RobustCommand|PairedDelimiter))$/;
/** Letters made of a command: the word around them is not in one piece. */
const ACCENT_SIGNS = "'`^\"~=.";
const ACCENT_NAMES = new Set("c v u H t k r b d o O l L i j ss ae AE oe OE aa AA dh th".split(" "));

const LETTER = /\p{L}/u;
const CHUNK = /[\p{L}\p{M}\p{N}'\u2019_@.:+/=#-]+/uy;
const PART = /[\p{L}\p{M}'\u2019]+/gu;
/** An address, a name in code, a number, `e.g.`, `main.tex`. */
const NOT_WORDS = /[\p{N}_@#=]|:\/\/|\p{L}[.:]\p{L}/u;
/** `al.`, `Fig.`, `Dr.`: the sentence goes on. */
const ABBREVIATED =
  /(?:^|[^\p{L}])(?:\p{L}|\p{Lu}{2,3}|al|vs|cf|ca|etc|resp|approx|Dr|Mr|Mrs|Ms|St|Prof|ThS|No|Vol|pp|(?:Fig|Eq|Ref|Sec|Tab|Ch|Alg)s?)\.$/u;

const LONGEST_ARGUMENT = 5000;

/** Where the group that opens at `open` ends (exclusive), or -1. It cannot hold an empty line. */
function groupEnd(source: string, open: number): number {
  const opening = source[open];
  const closing = opening === "[" ? "]" : opening === "(" ? ")" : "}";
  const limit = Math.min(source.length, open + LONGEST_ARGUMENT);
  let depth = 0;
  for (let i = open; i < limit; i += 1) {
    const char = source[i];
    if (char === "\\") i += 1;
    else if (char === "\n" && /^\n[ \t]*\r?\n/.test(source.slice(i, i + 40))) return -1;
    else if (char === closing && depth === 1) return i + 1;
    else if (char === opening || (char === "{" && opening !== "{")) depth += 1;
    else if (char === "}" && opening !== "{") depth -= 1;
    else if (char === closing) depth -= 1;
  }
  return -1;
}

/** Reads the source once and gives the words of each paragraph. */
export function proseParagraphs(source: string): ProseWord[][] {
  const paragraphs: ProseWord[][] = [];
  let words: ProseWord[] = [];
  let first = true;
  /** The next letters belong to what was just read. */
  let glued = false;
  /** Brace depths at which a heading ends. */
  const headings: number[] = [];
  let depth = 0;
  let i = 0;

  const endParagraph = () => {
    if (words.length) paragraphs.push(words);
    words = [];
    first = true;
  };

  const skipGroup = (): boolean => {
    const end = groupEnd(source, i);
    if (end < 0) return false;
    i = end;
    return true;
  };

  /** Past the `[options]` and as many `{arguments}` that follow without a space. */
  const skipArguments = (count: number) => {
    let left = count;
    while (i < source.length) {
      if (source[i] === "[" ? skipGroup() : source[i] === "{" && left > 0 && skipGroup()) {
        if (source[i - 1] === "}") left -= 1;
      } else return;
    }
  };

  const readCommand = () => {
    const from = i;
    i += 1;
    while (i < source.length && /[a-zA-Z@]/.test(source[i]!)) i += 1;
    const name = source.slice(from + 1, i);
    if (!name) {
      const sign = source[i] ?? "";
      i += 1;
      if (sign === "[" || sign === "(") {
        const end = source.indexOf(sign === "[" ? "\\]" : "\\)", i);
        if (end >= 0) i = end + 2;
      } else if (sign === "\\") {
        if (source[i] === "[") skipGroup();
      } else if (sign === "_") glued = true;
      else if (sign && ACCENT_SIGNS.includes(sign)) {
        if (source[i] !== "{") i += 1;
        else skipGroup();
        glued = true;
      }
      return;
    }

    if (ACCENT_NAMES.has(name)) {
      while (source[i] === " ") i += 1;
      if (source[i] === "{") skipGroup();
      glued = true;
      return;
    }
    if (source[i] === "*") i += 1;

    if (name === "begin") {
      const end = source[i] === "{" ? groupEnd(source, i) : -1;
      if (end < 0) return;
      const environment = source.slice(i + 1, end - 1);
      i = end;
      if (SILENT_ENVIRONMENTS.has(environment.replace(/\*$/, ""))) {
        const close = source.indexOf(`\\end{${environment}}`, i);
        i = close < 0 ? source.length : close;
      } else skipArguments(Infinity);
      first = true;
      return;
    }
    if (name === "verb" || name === "lstinline" || name === "mintinline") {
      if (name !== "verb") skipArguments(name === "mintinline" ? 1 : 0);
      if (name !== "verb" && source[i] === "{") skipGroup();
      else {
        const end = source.indexOf(source[i] ?? " ", i + 1);
        if (end >= 0) i = end + 1;
      }
      return;
    }
    if (name === "def" || DEFINITIONS.test(name)) {
      // \def\name#1{…} and \newcommand\name[1]{…}; \newcommand{\name}[1]{…} has its groups below.
      const defined = /\s*\\[a-zA-Z@]+(?:#\d)*\s*/y;
      defined.lastIndex = i;
      if (defined.test(source)) i = defined.lastIndex;
      skipArguments(Infinity);
      return;
    }
    if (name === "par") endParagraph();
    if (name === "cmidrule" && source[i] === "(") skipGroup();

    const silent = SILENT_FAMILY.test(name) ? Infinity : (SILENT_ARGUMENTS.get(name) ?? 0);
    if (HEADINGS.has(name)) {
      if (name === "item") first = true;
      else endParagraph();
    }
    if (name !== "item") skipArguments(silent);
    if (silent === Infinity) return;
    if (TEXT_COMMANDS.has(name)) {
      if (HEADINGS.has(name) && source[i] === "{") headings.push(depth);
      return;
    }
    while (source[i] === "{") {
      const end = groupEnd(source, i);
      if (end < 0 || /\s/.test(source.slice(i + 1, end - 1).trim())) return;
      i = end;
    }
  };

  const readChunk = (chunk: string) => {
    const start = i;
    i += chunk.length;
    const after = source[i];
    // `Schr\"odinger`, `my\_name`: only a piece of the word is here.
    const cut =
      after === "\\" &&
      (source[i + 1] === "_" ||
        ACCENT_SIGNS.includes(source[i + 1] ?? " ") ||
        ACCENT_NAMES.has(/^[a-zA-Z]*/.exec(source.slice(i + 1, i + 4))![0]));
    const partOfWord = glued || cut || source[start - 1] === "}";
    glued = false;

    const joined = /\p{L}-|-\p{L}/u.test(chunk);
    const inHeading = headings.length > 0;
    if (!partOfWord && !NOT_WORDS.test(chunk.replace(/^[.:]+|[.:]+$/g, ""))) {
      for (const { 0: part, index } of chunk.matchAll(PART)) {
        const lead = /^['\u2019]*/.exec(part)![0].length;
        const text = part.slice(lead).replace(/['\u2019]+$/, "");
        if (!LETTER.test(text)) continue;
        const from = start + index + lead;
        words.push({
          text,
          start: from,
          end: from + text.length,
          first: first || inHeading,
          joined,
        });
        first = false;
      }
    } else first = false;
    if (/[.:]$/.test(chunk) && !ABBREVIATED.test(chunk)) first = true;
  };

  // What stands before the text of the document is for LaTeX, but for the title.
  const body = source.indexOf("\\begin{document}");
  if (body >= 0 || source.includes("\\documentclass")) {
    const preamble = source.slice(0, body < 0 ? source.length : body);
    const title = /^[^%\n]*\\title\*?(?=[[{])/m.exec(preamble);
    if (title) {
      i = title.index + title[0].length;
      if (source[i] === "[") skipGroup();
      const end = source[i] === "{" ? groupEnd(source, i) : -1;
      if (end > 0) {
        for (const paragraph of proseParagraphs(source.slice(i + 1, end - 1))) {
          for (const word of paragraph) {
            word.start += i + 1;
            word.end += i + 1;
            word.first = true;
          }
          paragraphs.push(paragraph);
        }
      }
    }
    i = body < 0 ? source.length : body + "\\begin{document}".length;
  }

  while (i < source.length) {
    const char = source[i]!;
    if (char === "\\") {
      readCommand();
      continue;
    }
    CHUNK.lastIndex = i;
    const chunk = CHUNK.exec(source)?.[0];
    if (chunk) {
      readChunk(chunk);
      continue;
    }
    glued = false;
    if (char === "%") {
      const end = source.indexOf("\n", i);
      i = end < 0 ? source.length : end;
      continue;
    }
    if (char === "$") {
      const sign = source[i + 1] === "$" ? "$$" : "$";
      let end = source.indexOf(sign, i + sign.length);
      while (end >= 0 && source[end - 1] === "\\") end = source.indexOf(sign, end + 1);
      // One without its other half, still being typed, does not take the next paragraphs.
      const closed = end >= 0 && !/\n[ \t]*\r?\n/.test(source.slice(i, end));
      i = closed ? end + sign.length : i + sign.length;
      first = false;
      continue;
    }
    if (char === "{") depth += 1;
    else if (char === "}") {
      depth -= 1;
      if (headings.length && headings.at(-1)! >= depth) {
        headings.pop();
        endParagraph();
      }
    } else if (char === "?" || char === "!" || char === "&") first = true;
    else if (char === "\n" && /^\n[ \t]*\r?\n/.test(source.slice(i, i + 40))) {
      endParagraph();
      headings.length = 0;
      depth = 0;
    }
    i += 1;
  }
  endParagraph();
  return paragraphs;
}
