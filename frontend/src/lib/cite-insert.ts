/** Pure helpers for "cite this sentence": where the \cite goes and which command to use. */

const CITE_COMMANDS = ["cite", "citep", "parencite", "autocite", "footcite"] as const;
export type CiteCommand = (typeof CITE_COMMANDS)[number];

/** The parenthetical cite command the manuscript uses most (\citet is textual, so never picked). */
export function preferredCiteCommand(latex: string): CiteCommand {
  let best: CiteCommand = "cite";
  let bestCount = 0;
  for (const command of CITE_COMMANDS) {
    const count = latex.split(`\\${command}{`).length - 1 + latex.split(`\\${command}[`).length - 1;
    if (count > bestCount) {
      best = command;
      bestCount = count;
    }
  }
  return best;
}

// A trailing \cite-like command (optionally followed by closing punctuation) whose key list we extend.
const TRAILING_CITE_RE =
  /\\(?:cite|citep|parencite|autocite|footcite)\*?(?:\[[^\]\n]{0,200}\]){0,2}\{([^{}\n]{0,500})\}(\s{0,3}[.,;:!?]?\s{0,3})$/;
const TRAILING_PUNCT_RE = /([.,;:!?]+["')\]]{0,2})$/;

/**
 * `text` with `key` cited at its end: added to a citation already closing the sentence, else as
 * `~\cmd{key}` before the final punctuation ("…the field~\cite{k}."), else appended.
 */
export function insertCitation(text: string, key: string, command: CiteCommand = "cite"): string {
  const trailing = TRAILING_CITE_RE.exec(text);
  if (trailing) {
    const keys = trailing[1].split(",").map((k) => k.trim());
    if (keys.includes(key)) return text;
    const closeAt = trailing.index + trailing[0].length - trailing[2].length - 1; // the "}"
    return `${text.slice(0, closeAt)},${key}${text.slice(closeAt)}`;
  }
  const cite = `~\\${command}{${key}}`;
  const punct = TRAILING_PUNCT_RE.exec(text);
  if (punct) return `${text.slice(0, punct.index).replace(/\s+$/, "")}${cite}${punct[1]}`;
  return `${text.replace(/\s+$/, "")}${cite}`;
}

export type CiteTarget = {
  /** Project file holding the sentence. */
  file: string;
  /** Offsets of the selected sentence in that file, and its text when it was selected. */
  start: number;
  end: number;
  text: string;
  /** The paragraph around it, sent along to rank the suggestions. */
  context: string;
};

/** The selection trimmed of surrounding whitespace, with its paragraph; null when it is blank. */
export function citeTargetFromSelection(
  content: string,
  file: string,
  start: number,
  end: number,
): CiteTarget | null {
  let s = Math.max(0, Math.min(start, end));
  let e = Math.min(content.length, Math.max(start, end));
  while (s < e && /\s/.test(content[s])) s += 1;
  while (e > s && /\s/.test(content[e - 1])) e -= 1;
  if (e <= s) return null;
  const before = content.lastIndexOf("\n\n", s);
  const after = content.indexOf("\n\n", e);
  const from = before === -1 ? 0 : before + 2;
  const to = after === -1 ? content.length : after;
  return {
    file,
    start: s,
    end: e,
    text: content.slice(s, e),
    context: content.slice(Math.max(from, s - 1500), Math.min(to, e + 1500)),
  };
}

/** The edit that cites `key` at the end of the target, or null if the text there has changed. */
export function planCiteInsertion(
  content: string,
  target: CiteTarget,
  key: string,
  command: CiteCommand,
): {
  selectionStart: number;
  selectionEnd: number;
  originalText: string;
  replacementText: string;
} | null {
  if (content.slice(target.start, target.end) !== target.text) return null;
  const replacementText = insertCitation(target.text, key, command);
  if (replacementText === target.text) return null;
  return {
    selectionStart: target.start,
    selectionEnd: target.end,
    originalText: target.text,
    replacementText,
  };
}
