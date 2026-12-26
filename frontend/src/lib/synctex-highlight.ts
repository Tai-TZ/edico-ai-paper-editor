/**
 * From a double click in the PDF to the word in the source. SyncTeX only tells the line, and a
 * paragraph is often one long line, so the word is found by the words printed around it.
 */

export type SynctexWordHighlight = {
  line: number;
  start: number;
  end: number;
};

/** The word clicked on, and the words printed around it, nearest first. All in lower case. */
export type ClickedText = { word: string; before: string[]; after: string[] };

const WORD = /[\p{L}\p{N}]+/gu;
const WORD_CHAR = /[\p{L}\p{N}]/u;
/** Words of the printed text to compare with. */
const NEIGHBOURS = 4;
/** Words of the source to look for them in: commands stand between them. */
const REACH = 8;
/** Lines to search above: a slide has the line where it ends. Below, a line or two of a paragraph. */
const LINES_ABOVE = 50;
const LINES_BELOW = 3;
/** What a line of distance costs, in neighbours. */
const PER_LINE = 0.05;

const wordsIn = (text: string) => text.normalize("NFC").toLowerCase().match(WORD) ?? [];

/** The word at `offset` of one of the pieces the PDF's text is in. */
export function wordAt(pieces: string[], index: number, offset: number): ClickedText | null {
  const text = pieces[index] ?? "";
  let start = Math.min(offset, text.length);
  let end = start;
  while (start > 0 && WORD_CHAR.test(text[start - 1])) start -= 1;
  while (end < text.length && WORD_CHAR.test(text[end])) end += 1;
  if (start === end) return null;
  const near = (from: number, to: number) => pieces.slice(Math.max(0, from), to).join(" ");
  const before = wordsIn(`${near(index - NEIGHBOURS, index)} ${text.slice(0, start)}`);
  const after = wordsIn(`${text.slice(end)} ${near(index + 1, index + 1 + NEIGHBOURS)}`);
  return {
    word: text.slice(start, end).normalize("NFC").toLowerCase(),
    before: before.slice(-NEIGHBOURS).reverse(),
    after: after.slice(0, NEIGHBOURS),
  };
}

function caretAt(x: number, y: number): { node: Node; offset: number } | null {
  // Safari learned the standard name late.
  if (document.caretPositionFromPoint) {
    const caret = document.caretPositionFromPoint(x, y);
    return caret && { node: caret.offsetNode, offset: caret.offset };
  }
  const range = document.caretRangeFromPoint?.(x, y);
  return range ? { node: range.startContainer, offset: range.startOffset } : null;
}

/** What is printed at a point of the window; `layer` holds the text of the page. */
export function clickedText(layer: HTMLElement, x: number, y: number): ClickedText | null {
  const caret = caretAt(x, y);
  if (!caret || caret.node.nodeType !== Node.TEXT_NODE || !layer.contains(caret.node)) return null;
  const walker = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT);
  const pieces: string[] = [];
  let index = -1;
  while (walker.nextNode()) {
    if (walker.currentNode === caret.node) index = pieces.length;
    pieces.push(walker.currentNode.nodeValue ?? "");
  }
  return wordAt(pieces, index, caret.offset);
}

/** The clicked word in the source, near the line SyncTeX gave; null when TeX made it itself. */
export function findClickedWord(
  source: string,
  line: number,
  { word, before, after }: ClickedText,
): SynctexWordHighlight | null {
  const first = Math.max(1, line - LINES_ABOVE);
  const tokens = source
    .split(/\r?\n/)
    .slice(first - 1, line + LINES_BELOW)
    .flatMap((text, i) =>
      Array.from(text.matchAll(WORD), (match) => ({
        text: match[0].normalize("NFC").toLowerCase(),
        line: first + i,
        start: match.index,
        end: match.index + match[0].length,
      })),
    );

  let best: SynctexWordHighlight | null = null;
  let bestScore = -Infinity;
  tokens.forEach((token, i) => {
    const whole = token.text === word;
    // A word cut at the end of a printed line is part of the one in the source.
    if (!whole && (word.length < 3 || !token.text.includes(word))) return;
    const found = (words: string[], from: number, to: number) => {
      const nearby = new Set(tokens.slice(Math.max(0, from), to).map(({ text }) => text));
      return words.filter((neighbour) => nearby.has(neighbour)).length;
    };
    const neighbours = found(before, i - REACH, i) + found(after, i + 1, i + 1 + REACH);
    if (!neighbours && before.length + after.length) return;
    const score = neighbours + (whole ? 1 : 0) - Math.abs(token.line - line) * PER_LINE;
    if (score <= bestScore) return;
    bestScore = score;
    best = { line: token.line, start: token.start, end: token.end };
  });
  return best;
}
