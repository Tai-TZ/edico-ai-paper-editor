/**
 * An image added to the text: where it can stand, what is written there, and what its file is called.
 */

import { isImageAssetFile } from "@/lib/project-store";

export type Figure = {
  path: string;
  /** Share of the column's width, 1 for all of it. */
  scale: number;
};

export type FigurePlace =
  /** The file name of an `\includegraphics` that is there already. */
  | { kind: "name"; start: number; end: number }
  /** An image more in the figure around the cursor. */
  | { kind: "image"; at: number }
  /** A figure of its own. */
  | { kind: "figure"; at: number };

const BODY = "\\begin{document}";
const BODY_END = "\\end{document}";

const names = (list: string) => new Set(list.split(" ").flatMap((name) => [name, `${name}*`]));

const FIGURES = names("figure wrapfigure subfigure SCfigure");
const MATH = names(
  "equation align alignat gather multline flalign eqnarray displaymath math subequations",
);
/** A figure in one of these does not compile, or looks out of place: it goes below them. */
const CLOSED = new Set([
  ...MATH,
  ...names("itemize enumerate description table wraptable tabular tabularx longtable array"),
  ...names("verbatim lstlisting minted comment algorithm algorithmic tikzpicture minipage"),
  ...names("abstract frontmatter titlepage keyword keywords thebibliography multicols"),
]);

/** Lines that begin something new; any other line goes on with the paragraph above it. */
const NEW_BLOCK =
  /^\s*(?:$|%|\\(?:end|part|chapter|(?:sub)*section|(?:sub)?paragraph|item|bibliography|bibliographystyle|printbibliography|appendix|input|include|maketitle|clearpage|newpage)\b)/;

/** An escaped character, a comment, or something that opens or closes. */
const TOKEN = /\\(?:begin|end)\s*\{([^{}\n]{1,60})\}|\\[^a-zA-Z]|%.*|[{}]/g;

const INCLUDE = /\\includegraphics\*?\s*(?:\[[^\][\n]{0,300}\])?\s*\{/;
const INCLUDE_BEFORE = new RegExp(`${INCLUDE.source}([^{}\\n]*)$`);
const INCLUDE_EMPTY = new RegExp(`${INCLUDE.source}(\\s*)\\}`);

/** The end of the line `from` is on. */
function lineBreakAt(text: string, from: number): number {
  const newline = text.indexOf("\n", from);
  return newline < 0 ? text.length : newline;
}

function startsNewBlock(line: string): boolean {
  if (NEW_BLOCK.test(line)) return true;
  const opened = /^\s*\\begin\s*\{([^{}\n]{1,60})\}/.exec(line)?.[1];
  // An equation belongs to the sentence before it.
  return opened !== undefined && !MATH.has(opened);
}

/** The argument of `\includegraphics` the cursor is in, or an empty one on its line. */
function nameAt(latex: string, offset: number): FigurePlace | null {
  const lineStart = latex.lastIndexOf("\n", offset - 1) + 1;
  const line = latex.slice(lineStart, lineBreakAt(latex, offset));
  const before = INCLUDE_BEFORE.exec(line.slice(0, offset - lineStart));
  if (before) {
    const rest = /^[^{}]*/.exec(line.slice(offset - lineStart))![0];
    return { kind: "name", start: offset - before[1]!.length, end: offset + rest.length };
  }
  const empty = INCLUDE_EMPTY.exec(line);
  if (!empty) return null;
  const end = lineStart + empty.index + empty[0].length - 1;
  return { kind: "name", start: end - empty[1]!.length, end };
}

/**
 * Where an image dropped or pasted at `offset` goes: the first line end from there on that a figure
 * can follow, so that it splits no sentence, list or equation. Null in the preamble.
 */
export function figurePlace(latex: string, offset: number): FigurePlace | null {
  const bodyAt = latex.indexOf(BODY);
  const bodyStart = bodyAt < 0 ? 0 : bodyAt + BODY.length;
  if (offset < bodyStart) return null;
  const endAt = latex.lastIndexOf(BODY_END);
  const bodyEnd = endAt < bodyStart ? latex.length : endAt;

  const named = nameAt(latex, offset);
  if (named) return named;

  const open: string[] = [];
  let braces = 0;
  let hasCaption = false;
  let lineStart = bodyStart;
  while (lineStart <= bodyEnd) {
    const lineEnd = Math.min(lineBreakAt(latex, lineStart), bodyEnd);
    const line = latex.slice(lineStart, lineEnd);
    // No command takes an empty line in its argument, so a brace left open ends there.
    if (!line.trim()) braces = 0;
    for (const [token, name] of line.matchAll(TOKEN)) {
      if (token === "{") braces += 1;
      else if (token === "}") braces = Math.max(0, braces - 1);
      else if (name === undefined) continue;
      else if (token.startsWith("\\begin")) open.push(name);
      else if (open.includes(name)) {
        open.length = open.lastIndexOf(name);
        if (FIGURES.has(name)) hasCaption = false;
      }
    }
    const inFigure = open.some((name) => FIGURES.has(name));
    if (inFigure && line.includes("\\caption")) hasCaption = true;
    if (lineEnd >= offset && braces === 0) {
      // From its caption on a figure is finished: the next image is one of its own.
      if (inFigure && !hasCaption) return { kind: "image", at: lineEnd };
      const next = latex.slice(lineEnd + 1, lineBreakAt(latex, lineEnd + 1));
      const isOver = !line.trim() || lineEnd >= bodyEnd - 1 || startsNewBlock(next);
      if (isOver && !inFigure && !open.some((name) => CLOSED.has(name))) {
        return { kind: "figure", at: lineEnd };
      }
    }
    lineStart = lineEnd + 1;
  }
  return { kind: "figure", at: latex[bodyEnd - 1] === "\n" ? bodyEnd - 1 : bodyEnd };
}

/** A name for LaTeX: letters without accents, numbers, - and _. */
function plainName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/[^A-Za-z0-9_]+/g, "-")
    .slice(0, 60)
    .replace(/^-+|-+$/g, "");
}

const fileName = (path: string) => path.slice(path.lastIndexOf("/") + 1);
const folderOf = (path: string) => path.slice(0, path.lastIndexOf("/") + 1);
const withoutExtension = (name: string) => name.replace(/\.[^.]*$/, "");

/** `base`, or with the first number behind it that is still free. */
function firstFree(base: string, isTaken: (name: string) => boolean): string {
  let name = base;
  for (let n = 2; isTaken(name); n += 1) name = `${base}-${n}`;
  return name;
}

const include = ({ path, scale }: Figure) =>
  `\\includegraphics[width=${scale < 1 ? scale : ""}\\linewidth]{${path}}`;

/** Write the images at their place. The cursor goes to the first thing left to fill in. */
export function insertFigures(
  latex: string,
  place: FigurePlace,
  figures: readonly Figure[],
): { latex: string; caret: number } {
  const [first] = figures;
  if (!first) return { latex, caret: "at" in place ? place.at : place.end };
  if (place.kind === "name") {
    const closed = latex[place.end] === "}";
    const before = `${latex.slice(0, place.start)}${first.path}}`;
    const caret = before.length;
    const after = latex.slice(place.end + (closed ? 1 : 0));
    const next = before + after;
    if (figures.length === 1) return { latex: next, caret };
    return insertFigures(next, { kind: "image", at: lineBreakAt(next, caret) }, figures.slice(1));
  }

  const { at } = place;
  if (place.kind === "image") {
    const line = latex.slice(latex.lastIndexOf("\n", at - 1) + 1, at);
    const indent = /^[ \t]*/.exec(line)![0];
    // On the line that opens the figure, one step further in.
    const inside = /^\s*\\begin\b/.test(line) ? `${indent}  ` : indent;
    const text = figures.map((figure) => `\n${inside}${include(figure)}`).join("");
    return { latex: latex.slice(0, at) + text + latex.slice(at), caret: at + text.length };
  }

  const labels = new Set([...latex.matchAll(/\\label\{([^{}\n]{1,200})\}/g)].map((m) => m[1]!));
  const blocks = figures.map((figure) => {
    const name = plainName(withoutExtension(fileName(figure.path))) || "figure";
    const label = firstFree(`fig:${name}`, (taken) => labels.has(taken));
    labels.add(label);
    return [
      "\\begin{figure}[htbp]",
      "  \\centering",
      `  ${include(figure)}`,
      "  \\caption{}",
      `  \\label{${label}}`,
      "\\end{figure}",
    ].join("\n");
  });

  // Empty lines on both sides: the paragraphs around the figure stay two.
  const above = latex.slice(0, at).replace(/[ \t]+$/, "");
  const below = latex.slice(at).replace(/^[ \t]+/, "");
  const newlinesAbove = /\n*$/.exec(above)![0].length;
  const newlinesBelow = /^\n*/.exec(below)![0].length;
  const lead = above ? "\n".repeat(Math.max(0, 2 - newlinesAbove)) : "";
  const trail = "\n".repeat(Math.max(0, (below.trim() ? 2 : 1) - newlinesBelow));
  const start = above + lead;
  const text = blocks.join("\n\n");
  return {
    latex: start + text + trail + below,
    caret: start.length + text.indexOf("\\caption{") + "\\caption{".length,
  };
}

/** The folder most images are in; `figures` for the first one. */
function figureFolder(paths: readonly string[]): string {
  const count = new Map<string, number>();
  for (const path of paths.filter(isImageAssetFile)) {
    count.set(folderOf(path), (count.get(folderOf(path)) ?? 0) + 1);
  }
  const [most] = [...count].sort((a, b) => b[1] - a[1]);
  return most ? most[0] : "figures/";
}

/**
 * Paths for new images. None of them is taken, in any folder: the compiler and the preview also find
 * an image by its name alone. `existing` are the paths of the project.
 */
export function newFigurePaths(files: readonly string[], existing: readonly string[]): string[] {
  const folder = figureFolder(existing);
  const taken = new Set(existing.map((path) => fileName(path).toLowerCase()));
  return files.map((file) => {
    const extension = /\.[^.]*$/.exec(file)?.[0].toLowerCase() ?? "";
    const plain = plainName(withoutExtension(file));
    // The browser calls everything that is pasted "image".
    const isUnnamed = !plain || plain === "image";
    const isTaken = (name: string) => taken.has(`${name}${extension}`.toLowerCase());
    let name = isUnnamed ? "figure-1" : firstFree(plain, isTaken);
    for (let n = 2; isUnnamed && isTaken(name); n += 1) name = `figure-${n}`;
    taken.add(`${name}${extension}`.toLowerCase());
    return `${folder}${name}${extension}`;
  });
}
