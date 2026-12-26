/** The places of the user's own paper that a chat answer names by number. */

export type PaperPassage = {
  n: number;
  file: string;
  /** Where the passage began when the answer was written, from 1. */
  line: number;
  /** The headings it stands under, joined by " / "; empty before the first one. */
  section: string;
  /** The beginning of its first line, as it is in the file. */
  start: string;
  /** Its first words as plain text (of a table or a figure: the caption). */
  quote: string;
};

/** The line the passage begins on now: lines may have been added or removed since the answer. */
export function currentLine(text: string, { line, start }: PaperPassage): number {
  const lines = text.split("\n");
  let nearest = 0;
  lines.forEach((content, i) => {
    if (!content.includes(start)) return;
    if (!nearest || Math.abs(i + 1 - line) < Math.abs(nearest - line)) nearest = i + 1;
  });
  return nearest || Math.min(line, lines.length);
}
