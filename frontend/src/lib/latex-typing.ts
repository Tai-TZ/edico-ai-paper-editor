/**
 * What the editing keys do to the LaTeX source: bold and italic, comments, indentation, the next
 * item of a list, pairs of braces. Pure functions from the text and its selection to the new text
 * and selection, or null when the browser should do what it always does.
 */

import { newEnvironmentRest, openEnvironments } from "@/lib/latex-completion";

export type TextState = { text: string; start: number; end: number };

type Change = { from: number; to: number; insert: string };

export const INDENT = "  ";

/** A place in the old text, in the new one; `after` puts it behind what is inserted right there. */
function moved(changes: readonly Change[], place: number, after: boolean): number {
  let shift = 0;
  for (const { from, to, insert } of changes) {
    if (from > place || (from === place && to === from && !after)) break;
    if (to > place) return from + shift + insert.length;
    shift += insert.length - (to - from);
  }
  return place + shift;
}

/** `changes` are in the order of the text and do not overlap. */
function apply(text: string, changes: readonly Change[]): string {
  let result = "";
  let at = 0;
  for (const { from, to, insert } of changes) {
    result += text.slice(at, from) + insert;
    at = to;
  }
  return result + text.slice(at);
}

const lineStartAt = (text: string, offset: number) =>
  offset > 0 ? text.lastIndexOf("\n", offset - 1) + 1 : 0;

const lineEndAt = (text: string, offset: number) => {
  const end = text.indexOf("\n", offset);
  return end < 0 ? text.length : end;
};

// ---------------------------------------------------------------------------------------------
// Where the caret is

const MATH_ENVIRONMENTS = new Set(
  "equation align gather multline eqnarray math displaymath flalign alignat".split(" "),
);
/** Their argument is text again, also inside a formula. */
const TEXT_COMMANDS = new Set(
  "text textbf textit textrm textnormal emph mbox intertext".split(" "),
);

const TOKEN = /%[^\n]*|\\(begin|end)\{([A-Za-z]+)\*?\}|\\([A-Za-z]+)\*?|\\[^]|\$\$?|[{}]/g;

/** An open `{`: where it is, and the command it is the argument of. */
type Group = { at: number; command: string; commandAt: number; math: boolean };

/**
 * The braces open at `offset`, and whether the text there is a formula. Neither goes on past an
 * empty line in a paper that compiles, so nothing before the last one is read.
 */
function readContext(text: string, offset: number): { math: boolean; groups: Group[] } {
  const before = text.slice(0, offset);
  let from = 0;
  for (let end = before.lastIndexOf("\n"); end > 0;) {
    const start = lineStartAt(before, end);
    if (!before.slice(start, end).trim()) {
      from = end;
      break;
    }
    end = start - 1;
  }
  return scan(text, from, offset);
}

function scan(text: string, from: number, offset: number): { math: boolean; groups: Group[] } {
  const groups: Group[] = [];
  let math = false;
  let command = { name: "", at: 0, end: -1 };
  for (const match of text.slice(from, offset).matchAll(TOKEN)) {
    const [token, edge, environment, name] = match;
    const at = from + match.index;
    if (token[0] === "%") {
      // Written in a comment: what is in front of it has nothing to do with it.
      if (at + token.length === offset)
        return scan(text, text.lastIndexOf("%", offset - 1) + 1, offset);
    } else if (edge) {
      if (MATH_ENVIRONMENTS.has(environment!)) math = edge === "begin";
    } else if (name) command = { name, at, end: at + token.length };
    else if (token === "\\(" || token === "\\[") math = true;
    else if (token === "\\)" || token === "\\]") math = false;
    else if (token[0] === "$") math = !math;
    else if (token === "{") {
      const own = command.end === at;
      groups.push({ at, command: own ? command.name : "", commandAt: own ? command.at : at, math });
      if (own && TEXT_COMMANDS.has(command.name)) math = false;
    } else if (token === "}") math = groups.pop()?.math ?? math;
  }
  return { math, groups };
}

export const inMath = (text: string, offset: number) => readContext(text, offset).math;

/** Offset of the `}` that closes the group opened before `from`, or -1. */
function closingBrace(text: string, from: number): number {
  let depth = 1;
  for (let i = from; i < text.length; i += 1) {
    const char = text[i];
    if (char === "\\") i += 1;
    else if (char === "{") depth += 1;
    else if (char === "}" && --depth === 0) return i;
  }
  return -1;
}

// ---------------------------------------------------------------------------------------------
// Bold and italic

export type TextStyle = "bold" | "italic";

const STYLES: Record<TextStyle, { text: string; math: string; all: RegExp }> = {
  bold: { text: "textbf", math: "mathbf", all: /^(?:textbf|mathbf|boldsymbol|bm)$/ },
  italic: { text: "textit", math: "mathit", all: /^(?:textit|mathit|emph)$/ },
};

/** A style command takes none of these: each part between them gets its own. */
const BETWEEN_PARTS =
  /\n[ \t]*\n|\\item\b(?:\[[^[\]\n]{0,200}\])?|\\\\(?:\[[^[\]\n]{0,40}\])?|\\(?:[a-z]*rule|hline)\b|(?<!\\)&/g;
const NOT_STYLED =
  /\\(?:begin|end|part|chapter|(?:sub){0,2}section|(?:sub)?paragraph|caption|includegraphics)\b|(?<!\\)%/;

const isWord = (char: string | undefined) => char !== undefined && /[\p{L}\p{M}\p{N}]/u.test(char);

/** `from` and `to` without the spaces at either end. */
function trimmed(text: string, from: number, to: number): [from: number, to: number] {
  while (from < to && /\s/.test(text[from]!)) from += 1;
  while (to > from && /\s/.test(text[to - 1]!)) to -= 1;
  return [from, to];
}

/** The word the caret stands in, not at its edge. */
function wordAround(text: string, caret: number): [from: number, to: number] | null {
  if (!isWord(text[caret - 1]) || !isWord(text[caret])) return null;
  let from = caret;
  let to = caret;
  while (isWord(text[from - 1])) from -= 1;
  while (isWord(text[to])) to += 1;
  return [from, to];
}

function hasOwnBraces(part: string): boolean {
  let depth = 0;
  for (const [token] of part.matchAll(/\\[^]|[{}]/g)) {
    if (token === "{") depth += 1;
    else if (token === "}" && --depth < 0) return false;
  }
  return depth === 0;
}

const hasOwnMath = (part: string) =>
  (part.match(/\\[^]|\$/g) ?? []).filter((t) => t === "$").length % 2 === 0;

/**
 * Bold or italic on, or off again where it already is. Without a selection it is for the word around
 * the caret, or for what is typed next. "no" when the command cannot go around what is selected.
 */
export function toggleStyle(state: TextState, style: TextStyle): TextState | "no" {
  const { text } = state;
  const { all, ...names } = STYLES[style];
  let [start, end] = trimmed(text, state.start, state.end);

  // Already in it: a caret at its end steps out, anything else takes the command away.
  const group = readContext(text, start).groups.findLast(({ command }) => all.test(command));
  const close = group ? closingBrace(text, group.at + 1) : -1;
  if (group && close >= end) {
    if (start === end && end === close && close > group.at + 1) {
      return { text, start: close + 1, end: close + 1 };
    }
    return unwrap(state, [{ from: group.commandAt, open: group.at, close }]);
  }

  if (start === end) {
    const word = wordAround(text, start);
    if (!word) {
      const insert = `\\${names[inMath(text, start) ? "math" : "text"]}{}`;
      const caret = start + insert.length - 1;
      return { text: text.slice(0, start) + insert + text.slice(start), start: caret, end: caret };
    }
    [start, end] = word;
    if (text[start - 1] === "\\") return "no"; // the name of a command
  }

  const parts: [from: number, to: number][] = [];
  let at = start;
  for (const gap of [...text.slice(start, end).matchAll(BETWEEN_PARTS), null]) {
    const part = trimmed(text, at, gap ? start + gap.index : end);
    if (part[0] < part[1]) parts.push(part);
    if (gap) at = start + gap.index + gap[0].length;
  }
  if (!parts.length) return "no";

  const wrapped = parts.map(([from, to]) => {
    const name = /^\\([a-z]+)\{/.exec(text.slice(from, from + 12));
    const open = from + (name?.[0].length ?? 0) - 1;
    return name && all.test(name[1]!) && closingBrace(text, open + 1) === to - 1
      ? { from, open, close: to - 1 }
      : null;
  });
  if (wrapped.every((part) => part !== null)) return unwrap(state, wrapped);

  const changes: Change[] = [];
  for (const [i, [from, to]] of parts.entries()) {
    const part = text.slice(from, to);
    if (wrapped[i]) continue;
    if (NOT_STYLED.test(part) || !hasOwnBraces(part) || !hasOwnMath(part)) return "no";
    const name = names[inMath(text, from) ? "math" : "text"];
    changes.push({ from, to: from, insert: `\\${name}{` }, { from: to, to, insert: "}" });
  }
  const collapsed = state.start === state.end;
  const one = parts.length === 1;
  return {
    text: apply(text, changes),
    start: moved(changes, collapsed ? state.start : start, one),
    end: moved(changes, collapsed ? state.start : end, !one),
  };
}

function unwrap(
  { text, start, end }: TextState,
  wrappers: { from: number; open: number; close: number }[],
): TextState {
  const changes = wrappers.flatMap(({ from, open, close }) => [
    { from, to: open + 1, insert: "" },
    { from: close, to: close + 1, insert: "" },
  ]);
  return {
    text: apply(text, changes),
    start: moved(changes, start, true),
    end: moved(changes, end, true),
  };
}

// ---------------------------------------------------------------------------------------------
// Whole lines

type Line = { from: number; text: string };

/** The lines the selection touches; one that it only reaches the start of is not meant. */
function selectedLines({ text, start, end }: TextState): Line[] {
  const last = end > start && text[end - 1] === "\n" ? end - 1 : end;
  const from = lineStartAt(text, start);
  let at = from;
  return text
    .slice(from, lineEndAt(text, last))
    .split("\n")
    .map((line) => {
      const start = at;
      at += line.length + 1;
      return { from: start, text: line };
    });
}

function changeLines(state: TextState, changes: Change[]): TextState | null {
  if (!changes.length) return null;
  return {
    text: apply(state.text, changes),
    start: moved(changes, state.start, true),
    end: moved(changes, state.end, true),
  };
}

const indentOf = (line: string) => /^[ \t]*/.exec(line)![0];

/** Comment the lines out, or back in when all of them are comments. */
export function toggleComment(state: TextState): TextState | null {
  const all = selectedLines(state);
  const written = all.filter((line) => line.text.trim());
  const lines = written.length ? written : all.slice(0, 1);
  const marks = lines.map((line) => /^([ \t]*)% ?/.exec(line.text));
  if (marks.every((mark) => mark !== null)) {
    return changeLines(
      state,
      lines.map(({ from }, i) => {
        const [mark, indent] = marks[i]!;
        return { from: from + indent!.length, to: from + mark.length, insert: "" };
      }),
    );
  }
  // In one column, so that what is commented out keeps its shape.
  const column = Math.min(...lines.map((line) => indentOf(line.text).length));
  return changeLines(
    state,
    lines.map(({ from }) => ({ from: from + column, to: from + column, insert: "% " })),
  );
}

export function indent(state: TextState): TextState | null {
  const { start, end } = state;
  if (start === end) return changeLines(state, [{ from: start, to: start, insert: INDENT }]);
  return changeLines(
    state,
    selectedLines(state)
      .filter((line) => line.text.trim())
      .map(({ from }) => ({ from, to: from, insert: INDENT })),
  );
}

export function outdent(state: TextState): TextState | null {
  return changeLines(
    state,
    selectedLines(state).flatMap(({ from, text }) => {
      const spaces = /^(?:\t| {1,2})/.exec(text)?.[0].length;
      return spaces ? [{ from, to: from + spaces, insert: "" }] : [];
    }),
  );
}

// ---------------------------------------------------------------------------------------------
// Enter

const EMPTY_ITEM = /^[ \t]*\\item(?:\[\])?[ \t]*$/;
const ITEM = /^([ \t]*)\\item\b[ \t]*(\[[^[\]]*\])?/;
const BEGIN_AT_END =
  /\\begin\{([A-Za-z]{1,40}\*?)\}(?:\[[^[\]]{0,200}\]|\{[^{}]{0,200}\}){0,3}[ \t]*$/;

/** Enter on an item with nothing in it ends the list, as in a word processor. */
function endList(text: string, from: number, to: number): TextState {
  const previous = text.slice(lineStartAt(text, from - 1), Math.max(0, from - 1));
  const next = text.slice(to + 1, lineEndAt(text, to + 1));
  const closes = /^([ \t]*)\\end\{([A-Za-z]{1,40})\}[ \t]*$/.exec(next);
  let result: string;
  let caret: number;
  if (!closes) {
    // More items follow: only this one goes.
    const kept = from + indentOf(text.slice(from, to)).length;
    result = text.slice(0, kept) + text.slice(to);
    caret = kept;
  } else if (BEGIN_AT_END.exec(previous)?.[1] === closes[2]) {
    // Nothing is left of the list, and LaTeX refuses an empty one.
    const kept = lineStartAt(text, from - 1) + indentOf(previous).length;
    result = text.slice(0, kept) + text.slice(to + 1 + next.length);
    caret = kept;
  } else {
    const head = `${text.slice(0, from)}${next}\n${closes[1]}`;
    result = head + text.slice(to + 1 + next.length);
    caret = head.length;
  }
  return { text: result, start: caret, end: caret };
}

/** Enter in a LaTeX file. `plain` (with Shift) only keeps the indentation. */
export function newLine(state: TextState, plain = false): TextState | null {
  const text = state.text.slice(0, state.start) + state.text.slice(state.end);
  const caret = state.start;
  const from = lineStartAt(text, caret);
  const to = lineEndAt(text, caret);
  const before = text.slice(from, caret);
  const atEnd = !text.slice(caret, to).trim();
  const indentation = indentOf(before);
  const put = (insert: string, place = insert.length): TextState => ({
    text: text.slice(0, caret) + insert + text.slice(caret),
    start: caret + place,
    end: caret + place,
  });

  if (!plain && EMPTY_ITEM.test(text.slice(from, to))) return endList(text, from, to);
  if (!plain && atEnd) {
    const item = ITEM.exec(before);
    if (item) {
      const insert = `\n${indentation}\\item${item[2] ? "[] " : " "}`;
      return put(insert, item[2] ? insert.length - 2 : insert.length);
    }
    const begun = BEGIN_AT_END.exec(before)?.[1];
    if (begun) {
      const rest = newEnvironmentRest(text, begun, indentation);
      if (rest) return put(rest.insert, rest.caret);
    }
  }
  return indentation ? put(`\n${indentation}`) : null;
}

// ---------------------------------------------------------------------------------------------
// Pairs

const PAIRS: Record<string, string> = { "{": "}", "[": "]", "(": ")", $: "$" };
/** What may stand behind a pair that is closed while its first half is typed. */
const NOTHING_FOLLOWS = /^(?:$|[\s.,;:!?)}\]&~\\])/;
const VERBATIM = /^(?:verbatim|lstlisting|minted|Verbatim|alltt)\*?$/;

/** An even number of backslashes before `offset`: what comes there is not escaped. */
function isPlain(text: string, offset: number): boolean {
  let from = offset;
  while (text[from - 1] === "\\") from -= 1;
  return (offset - from) % 2 === 0;
}

/** `char` is typed: goes around what is selected, or brings its other half. */
export function typePair({ text, start, end }: TextState, char: string): TextState | null {
  const put = (insert: string, place: number): TextState => ({
    text: text.slice(0, start) + insert + text.slice(end),
    start: start + place,
    end: start + place,
  });

  if (start < end) {
    const close = PAIRS[char];
    if (!close) return null;
    const changes = [
      { from: start, to: start, insert: char },
      { from: end, to: end, insert: close },
    ];
    return { text: apply(text, changes), start: start + 1, end: end + 1 };
  }

  if ((char !== "{" && char !== "}" && char !== "$") || !isPlain(text, start)) return null;
  const follows = text.slice(start, start + 1);
  if (char === "}") {
    // Step over the one that is there, unless the line still needs another.
    const line = text.slice(lineStartAt(text, start), lineEndAt(text, start));
    let missing = 0;
    for (const [token] of line.matchAll(/\\[^]|[{}]/g)) {
      if (token === "{") missing += 1;
      else if (token === "}") missing -= 1;
    }
    return follows === "}" && missing <= 0 ? put("", 1) : null;
  }
  if (char === "{") return NOTHING_FOLLOWS.test(follows) ? put("{}", 1) : null;

  if (inMath(text, start)) return follows === "$" ? put("", 1) : null;
  const written = VERBATIM.test(openEnvironments(text, start)[0] ?? "");
  if (written || isWord(text[start - 1]) || !NOTHING_FOLLOWS.test(follows)) return null;
  return put("$$", 1);
}

/** Backspace between the two halves of an empty pair takes both. */
export function erasePair({ text, start, end }: TextState): TextState | null {
  if (start !== end || start === 0 || !isPlain(text, start - 1)) return null;
  const pair = text.slice(start - 1, start + 1);
  if (pair !== "{}" && (pair !== "$$" || !inMath(text, start))) return null;
  return {
    text: text.slice(0, start - 1) + text.slice(start + 1),
    start: start - 1,
    end: start - 1,
  };
}
