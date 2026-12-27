/**
 * Completion for the LaTeX editor: citation keys from the project's .bib files, labels, commands,
 * environments and file names. Pure functions over the project text; the editor hook
 * (`components/editor/use-latex-completion.ts`) only adds state and keyboard handling.
 */

import { fieldValue, parseBibtex } from "@/lib/bib-import";
import { LATEX_COMMANDS, LATEX_ENVIRONMENTS } from "@/lib/latex-commands";
import type { ProjectFile } from "@/lib/project-store";

export type CompletionKind =
  | "command"
  | "citation"
  | "label"
  | "environment"
  | "environmentEnd"
  | "texFile"
  | "image"
  | "bibliography"
  | "bibResource";

export type CompletionContext = {
  kind: CompletionKind;
  /** What has been typed of the name so far. */
  query: string;
  /** Range the chosen name replaces: the whole name around the caret, not only what is before it. */
  start: number;
  end: number;
};

export type CompletionItem = {
  /** Unique within its list. */
  value: string;
  label: string;
  detail?: string;
};

export type CompletionEdit = {
  text: string;
  caret: number;
  /** The caret now sits in an argument that has its own completion (`\cite{|}`). */
  reopen: boolean;
};

export const MAX_COMPLETIONS = 50;
/** How far back on the line the command being completed is looked for. */
const LOOKBACK = 600;

const REFERENCE_COMMANDS = new Set(
  "ref eqref autoref cref Cref pageref nameref vref labelcref cpageref subref hyperref".split(" "),
);
const LIST_KINDS = new Set<CompletionKind>(["citation", "label", "bibliography"]);

function argumentKind(command: string): CompletionKind | null {
  if (REFERENCE_COMMANDS.has(command)) return "label";
  if (/cite/i.test(command) && !/style$/i.test(command)) return "citation";
  switch (command) {
    case "begin":
      return "environment";
    case "end":
      return "environmentEnd";
    case "input":
    case "include":
    case "subfile":
      return "texFile";
    case "includegraphics":
      return "image";
    case "bibliography":
      return "bibliography";
    case "addbibresource":
      return "bibResource";
    default:
      return null;
  }
}

/** True when an unescaped `%` earlier on the line makes the caret part of a comment. */
function inComment(before: string): boolean {
  for (let i = 0; i < before.length; i += 1) {
    if (before[i] === "\\") i += 1;
    else if (before[i] === "%") return true;
  }
  return false;
}

/** What is being typed at `caret`, or null when nothing there can be completed. */
export function completionContext(text: string, caret: number): CompletionContext | null {
  if (caret <= 0 || caret > text.length) return null;
  const lineStart = text.lastIndexOf("\n", caret - 1) + 1;
  const from = Math.max(lineStart, caret - LOOKBACK);
  const before = text.slice(from, caret);
  if (inComment(before)) return null;

  const command = /\\([A-Za-z]{1,40})$/.exec(before);
  if (command) {
    // `\\alpha` is a line break followed by a word, not a command.
    let slashes = 0;
    for (let i = command.index; i >= 0 && before[i] === "\\"; i -= 1) slashes += 1;
    if (slashes % 2 === 0) return null;
    let end = caret;
    while (end < text.length && /[A-Za-z]/.test(text[end]!)) end += 1;
    return { kind: "command", query: command[1]!, start: from + command.index, end };
  }

  const open = before.lastIndexOf("{");
  if (open < 0 || before.lastIndexOf("}") > open) return null;
  const owner = /\\([A-Za-z]{1,40})\*?(?:\[[^[\]]{0,200}\]){0,2}$/.exec(before.slice(0, open));
  const kind = owner ? argumentKind(owner[1]!) : null;
  if (!kind) return null;

  let start = open + 1;
  if (LIST_KINDS.has(kind)) start = Math.max(start, before.lastIndexOf(",") + 1);
  while (start < before.length && before[start] === " ") start += 1;
  let end = caret;
  while (end < text.length && !/[\s,{}\\%]/.test(text[end]!)) end += 1;
  return { kind, query: before.slice(start), start: from + start, end };
}

type FileEntries = {
  citations: CompletionItem[];
  labels: CompletionItem[];
  commands: string[];
  environments: string[];
};

const EMPTY: FileEntries = { citations: [], labels: [], commands: [], environments: [] };

/** Lowercase without accents, so "nguyen" finds "Nguyễn". */
function fold(value: string): string {
  return value.normalize("NFD").replace(/\p{M}/gu, "").replace(/[đĐ]/g, "d").toLowerCase();
}

function readableBibText(value: string): string {
  return value.replace(/[{}]/g, "");
}

function bibCitations(content: string): CompletionItem[] {
  return parseBibtex(content, Infinity).map((entry) => {
    const authors = readableBibText(fieldValue(entry.bibtex, "author")).split(/\s+and\s+/);
    const surname = authors[0]!.includes(",")
      ? authors[0]!.split(",")[0]!.trim()
      : (authors[0]!.trim().split(" ").pop() ?? "");
    const who = surname && authors.length > 1 ? `${surname} et al.` : surname;
    const year =
      fieldValue(entry.bibtex, "year") || fieldValue(entry.bibtex, "date").slice(0, 4) || "";
    return {
      value: entry.key,
      label: entry.key,
      detail: [who, year, readableBibText(entry.title)].filter(Boolean).join(", "),
    };
  });
}

const HEADING_BEFORE_LABEL =
  /\\(?:caption|chapter|(?:sub){0,2}section)\*?(?:\[[^[\]]{0,200}\])?\{/g;

/** The caption or heading a label belongs to: the last one opened shortly before it. */
function labelDetail(content: string, at: number): string {
  const window = content.slice(Math.max(0, at - 800), at);
  let opened = -1;
  for (const match of window.matchAll(HEADING_BEFORE_LABEL)) {
    opened = match.index + match[0].length;
  }
  if (opened < 0) return "";
  let depth = 1;
  let end = opened;
  while (end < window.length && depth > 0) {
    if (window[end] === "{") depth += 1;
    else if (window[end] === "}") depth -= 1;
    end += 1;
  }
  const title = window.slice(opened, depth === 0 ? end - 1 : end).replace(/\s+/g, " ");
  return title.length > 90 ? `${title.slice(0, 90)}…` : title;
}

function texEntries(source: string): FileEntries {
  const content = source.replace(/(?<!\\)%.*/g, "");
  const labels = [...content.matchAll(/\\label\{([^{}\n]{1,200})\}/g)].map((match) => ({
    value: match[1]!.trim(),
    label: match[1]!.trim(),
    detail: labelDetail(content, match.index),
  }));
  const citations = [
    ...content.matchAll(/\\bibitem(?:\[[^[\]]{0,300}\])?\{([^{}\n]{1,200})\}/g),
  ].map((match) => ({ value: match[1]!.trim(), label: match[1]!.trim() }));
  const commands = [
    ...content.matchAll(
      /\\(?:(?:re)?newcommand|providecommand|DeclareMathOperator|def)\*?\s{0,5}\{?\\([A-Za-z]{2,40})/g,
    ),
  ].map((match) => match[1]!);
  const environments = [
    ...content.matchAll(/\\(?:newenvironment|newtheorem)\*?\{([A-Za-z*]{1,40})\}/g),
  ].map((match) => match[1]!);
  return { citations, labels, commands, environments };
}

function uniqueByValue(items: CompletionItem[]): CompletionItem[] {
  const seen = new Set<string>();
  return items.filter((item) => !seen.has(item.value) && Boolean(seen.add(item.value)));
}

export type CompletionSource = {
  files: ProjectFile[];
  activeFile: string;
  /** Paths of the uploaded images. */
  images: string[];
};

/**
 * Names defined in the project. Each file is read again only when its text changed, so while the
 * author types only the open file is, and only when a list is actually asked for.
 */
export function createCompletionIndex() {
  let cache = new Map<string, { content: string; entries: FileEntries }>();
  return function read(files: ProjectFile[]): FileEntries {
    const next: typeof cache = new Map();
    for (const { path, content } of files) {
      const known = cache.get(path);
      const entries =
        known?.content === content
          ? known.entries
          : /\.bib$/i.test(path)
            ? { ...EMPTY, citations: bibCitations(content) }
            : texEntries(content);
      next.set(path, { content, entries });
    }
    cache = next;
    const all = [...next.values()].map(({ entries }) => entries);
    return {
      citations: uniqueByValue(all.flatMap((e) => e.citations)),
      labels: uniqueByValue(all.flatMap((e) => e.labels)),
      commands: [...new Set(all.flatMap((e) => e.commands))],
      environments: [...new Set(all.flatMap((e) => e.environments))],
    };
  };
}

export type CompletionIndex = ReturnType<typeof createCompletionIndex>;

/** Environments still open at `caret`, innermost first. */
export function openEnvironments(text: string, caret: number): string[] {
  const stack: string[] = [];
  const before = text.slice(0, caret).replace(/(?<!\\)%.*/g, "");
  for (const match of before.matchAll(/\\(begin|end)\{([A-Za-z*]{1,40})\}/g)) {
    if (match[1] === "begin") stack.push(match[2]!);
    else if (stack.lastIndexOf(match[2]!) >= 0) stack.length = stack.lastIndexOf(match[2]!);
  }
  return [...new Set(stack.reverse())];
}

const named = (value: string): CompletionItem => ({ value, label: value });

function candidates(
  context: CompletionContext,
  text: string,
  source: CompletionSource,
  index: CompletionIndex,
): CompletionItem[] {
  const paths = (pattern: RegExp) =>
    source.files.map((file) => file.path).filter((path) => pattern.test(path));
  switch (context.kind) {
    case "command":
      return uniqueByValue(
        [...index(source.files).commands, ...LATEX_COMMANDS.map(({ name }) => name)].map(
          (name) => ({ value: name, label: `\\${name}` }),
        ),
      );
    case "citation":
      return index(source.files).citations;
    case "label":
      return index(source.files).labels;
    case "environment":
      return uniqueByValue(
        [...index(source.files).environments, ...LATEX_ENVIRONMENTS.map(({ name }) => name)].map(
          named,
        ),
      );
    case "environmentEnd":
      return openEnvironments(text, context.start).map(named);
    case "texFile":
      return paths(/\.(?:tex|latex)$/i)
        .filter((path) => path !== source.activeFile)
        .map((path) => named(path.replace(/\.tex$/i, "")));
    case "image":
      return source.images.map(named);
    case "bibliography":
      return paths(/\.bib$/i).map((path) => named(path.replace(/\.bib$/i, "")));
    case "bibResource":
      return paths(/\.bib$/i).map(named);
  }
}

/**
 * What to offer for `context`, best first: names starting with the query, then names containing
 * it, then (citations, labels) authors, titles or captions containing every word of it.
 */
export function completionItems(
  context: CompletionContext,
  text: string,
  source: CompletionSource,
  index: CompletionIndex,
): CompletionItem[] {
  const all = candidates(context, text, source, index);
  if (context.kind === "command") {
    // Typed in full: Enter must stay a line break, not pick a longer command.
    if (all.some((item) => item.value === context.query)) return [];
    const query = context.query.toLowerCase();
    const matching = all.filter((item) => item.value.toLowerCase().startsWith(query));
    const sameCase = matching.filter((item) => item.value.startsWith(context.query));
    return [...new Set([...sameCase, ...matching])].slice(0, MAX_COMPLETIONS);
  }
  const query = fold(context.query.trim());
  const words = query.split(/\s+/);
  const ranked: CompletionItem[][] = [[], [], []];
  for (const item of all) {
    const name = fold(item.value);
    if (name.startsWith(query)) ranked[0]!.push(item);
    else if (name.includes(query)) ranked[1]!.push(item);
    else if (item.detail) {
      const detail = fold(item.detail);
      if (words.every((word) => detail.includes(word))) ranked[2]!.push(item);
    }
  }
  const items = ranked.flat().slice(0, MAX_COMPLETIONS);
  return items.length === 1 && items[0]!.value === context.query ? [] : items;
}

function splice(text: string, start: number, end: number, snippet: string): CompletionEdit {
  const mark = snippet.indexOf("$0");
  const insert = mark < 0 ? snippet : snippet.slice(0, mark) + snippet.slice(mark + 2);
  return {
    text: text.slice(0, start) + insert + text.slice(end),
    caret: start + (mark < 0 ? insert.length : mark),
    reopen: false,
  };
}

function countOf(text: string, needle: string): number {
  return text.split(needle).length - 1;
}

/**
 * What follows the `\begin{name}` just written in `text`: a first line of its content, where the
 * caret goes, and its end. Null when an `\end{name}` is already waiting for it.
 */
export function newEnvironmentRest(
  text: string,
  name: string,
  indent: string,
): { insert: string; caret: number } | null {
  if (countOf(text, `\\begin{${name}}`) <= countOf(text, `\\end{${name}}`)) return null;
  const body = (LATEX_ENVIRONMENTS.find((env) => env.name === name)?.body ?? "$0")
    .split("\n")
    .map((line) => `${indent}  ${line}`)
    .join("\n");
  const snippet = `\n${body}\n${indent}\\end{${name}}`;
  const caret = snippet.indexOf("$0");
  return { insert: snippet.slice(0, caret) + snippet.slice(caret + 2), caret };
}

/** The text with `item` put in place of what was typed, and where the caret goes. */
export function applyCompletion(
  text: string,
  context: CompletionContext,
  item: CompletionItem,
): CompletionEdit {
  const { kind, start, end } = context;
  if (kind === "command") {
    const known = LATEX_COMMANDS.find(({ name }) => name === item.value);
    const hasArgument = text[end] === "{" || text[end] === "[";
    const snippet = hasArgument ? undefined : known?.snippet;
    const edit = splice(text, start, end, snippet ?? `\\${item.value}`);
    return { ...edit, reopen: Boolean(snippet && completionContext(edit.text, edit.caret)) };
  }

  const closed = text[end] === "}";
  if (kind === "environment") {
    const after = end + (closed ? 1 : 0);
    const restOfLine = text.slice(after).split("\n", 1)[0]!;
    if (!restOfLine.trim()) {
      const name = item.value;
      const lineStart = text.lastIndexOf("\n", start - 1) + 1;
      const indent = /^[ \t]*/.exec(text.slice(lineStart, start))![0];
      const options = LATEX_ENVIRONMENTS.find((env) => env.name === name)?.options ?? "";
      const begin = `${name}}${options}`;
      const written = text.slice(0, start) + begin + text.slice(after);
      const rest = newEnvironmentRest(written, name, indent);
      if (rest) {
        const at = start + begin.length;
        return {
          text: written.slice(0, at) + rest.insert + written.slice(at),
          caret: at + rest.caret,
          reopen: false,
        };
      }
    }
  }
  // Leave the caret after the closing brace; in `{a,|b}` stay before the comma.
  const edit = splice(text, start, end, item.value);
  if (closed) return { ...edit, caret: edit.caret + 1 };
  if (text[end] === ",") return edit;
  return splice(text, start, end, `${item.value}}`);
}
