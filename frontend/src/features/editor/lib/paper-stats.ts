import { includedFiles, type TexFile } from "@/lib/project-includes";

export type PaperStats = {
  /** Text, headings and captions together. */
  words: number;
  wordsInText: number;
  wordsInHeaders: number;
  wordsInCaptions: number;
  headers: number;
  figures: number;
  mathInlines: number;
  mathDisplayed: number;
};

const EMPTY: PaperStats = {
  words: 0,
  wordsInText: 0,
  wordsInHeaders: 0,
  wordsInCaptions: 0,
  headers: 0,
  figures: 0,
  mathInlines: 0,
  mathDisplayed: 0,
};

const DISPLAY_MATH = new Set([
  "equation",
  "align",
  "alignat",
  "gather",
  "multline",
  "flalign",
  "eqnarray",
  "displaymath",
]);
const NOT_PROSE = new Set([
  ...DISPLAY_MATH,
  "math",
  "tikzpicture",
  "verbatim",
  "lstlisting",
  "minted",
  "comment",
  "filecontents",
  "thebibliography",
]);

const BEGIN_RE = /\\begin\{([a-zA-Z]{1,40})(\*?)\}/g;
const HEADER_RE =
  /\\(?:title|part|chapter|(?:sub){0,2}section|(?:sub)?paragraph)\*?(?:\[[^\][]{0,300}\])?(?=\{)/g;
const CAPTION_RE = /\\caption\*?(?:\[[^\][]{0,500}\])?(?=\{)/g;
const DISPLAY_BRACKETS_RE = /\\\[[\s\S]{0,5000}?\\\]|\$\$[^$]{0,5000}\$\$/g;
const INLINE_MATH_RE = /\\\((?:[^\\]|\\(?!\))){0,2000}\\\)|(?<!\\)\$(?:[^$\\]|\\[\s\S]){1,2000}\$/g;
/** Commands whose argument is not read as text: keys, file names, lengths. */
const SILENT_COMMAND_RE =
  /\\(?:[a-zA-Z]{0,20}cite[a-zA-Z]{0,20}|[a-zA-Z]{0,20}ref|label|includegraphics|input|include|subfile|bibliography|bibliographystyle|addbibresource|usepackage|documentclass|graphicspath|[hv]space|url|href|(?:this)?pagestyle|date|author|affil|email|begin\{(?:tabular|tabularx|longtable|array|minipage|multicols)\}|begin|end)\*?(?:\[[^\][]{0,300}\]){0,2}\{[^{}]{0,1000}\}(?:\[[^\][]{0,300}\])?/g;

const LONGEST_ARGUMENT = 5000;

/** The argument in braces that opens at `open`, and where it ends. It cannot hold a blank line. */
function bracedArgument(source: string, open: number): { text: string; end: number } {
  let depth = 0;
  const limit = Math.min(source.length, open + LONGEST_ARGUMENT);
  for (let i = open; i < limit; i += 1) {
    const char = source[i];
    if (char === "\\") i += 1;
    else if (char === "{") depth += 1;
    else if (char === "}" && --depth === 0) return { text: source.slice(open + 1, i), end: i + 1 };
    else if (char === "\n" && source[i + 1] === "\n") break;
  }
  return { text: "", end: open + 1 };
}

/** Takes the arguments of `command` out of `source`. */
function takeArguments(source: string, command: RegExp): { taken: string[]; rest: string } {
  const taken: string[] = [];
  let rest = "";
  let from = 0;
  for (const match of source.matchAll(command)) {
    if (match.index < from) continue;
    const { text, end } = bracedArgument(source, match.index + match[0].length);
    taken.push(text);
    rest += `${source.slice(from, match.index)} `;
    from = end;
  }
  return { taken, rest: rest + source.slice(from) };
}

/** `source` without formulas, code and pictures. One still being typed has no end yet: it stays. */
function withoutEnvironments(source: string): string {
  let kept = "";
  let from = 0;
  for (const match of source.matchAll(BEGIN_RE)) {
    if (match.index < from || !NOT_PROSE.has(match[1])) continue;
    const close = `\\end{${match[1]}${match[2]}}`;
    const end = source.indexOf(close, match.index);
    if (end < 0) break;
    kept += `${source.slice(from, match.index)} `;
    from = end + close.length;
  }
  return kept + source.slice(from);
}

function countWords(latex: string): number {
  return latex
    .replace(SILENT_COMMAND_RE, " ")
    .replace(/\\\\|[~&]/g, " ")
    .replace(/\\[a-zA-Z@]+\*?(?:\[[^\][]{0,300}\])?/g, " ")
    .replace(/[\\{}]/g, "")
    .split(/\s+/)
    .filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
}

function countFile(content: string): PaperStats {
  const source = content.replace(/(^|[^\\])%.*$/gm, "$1");
  const [beforeBody, afterBegin] = source.split("\\begin{document}", 2);
  // The title usually stands before the document begins.
  const titles = afterBegin === undefined ? [] : takeArguments(beforeBody, HEADER_RE).taken;
  const body = (afterBegin ?? beforeBody).split("\\end{document}", 1)[0];

  const environments = [...body.matchAll(BEGIN_RE)].map((match) => match[1]);
  const plain = withoutEnvironments(body);
  const formulas = plain.match(DISPLAY_BRACKETS_RE)?.length ?? 0;
  const withInline = plain.replace(DISPLAY_BRACKETS_RE, " ");
  const text = withInline.replace(INLINE_MATH_RE, " ");
  const captions = takeArguments(text, CAPTION_RE);
  const headers = takeArguments(captions.rest, HEADER_RE);
  const headerTexts = [...titles, ...headers.taken];

  const wordsInText = countWords(headers.rest);
  const wordsInHeaders = countWords(headerTexts.join(" "));
  const wordsInCaptions = countWords(captions.taken.join(" "));
  return {
    words: wordsInText + wordsInHeaders + wordsInCaptions,
    wordsInText,
    wordsInHeaders,
    wordsInCaptions,
    headers: headerTexts.length,
    figures: body.match(/\\includegraphics\b/g)?.length ?? 0,
    mathInlines: withInline.match(INLINE_MATH_RE)?.length ?? 0,
    mathDisplayed: formulas + environments.filter((name) => DISPLAY_MATH.has(name)).length,
  };
}

/** A file keeps its object until its text changes, so only the file being edited is counted again. */
const counted = new WeakMap<TexFile, PaperStats>();

function statsOf(file: TexFile): PaperStats {
  const known = counted.get(file);
  if (known) return known;
  const stats = countFile(file.content);
  counted.set(file, stats);
  return stats;
}

/** Counts for the paper as it is compiled: the main file and every file it includes. */
export function paperStats(files: TexFile[], mainFile: string): PaperStats {
  const main = files.find((file) => file.path === mainFile);
  if (!main) return EMPTY;
  const total = { ...EMPTY };
  for (const file of includedFiles(files, main)) {
    const stats = statsOf(file);
    for (const key of Object.keys(total) as (keyof PaperStats)[]) total[key] += stats[key];
  }
  return total;
}
