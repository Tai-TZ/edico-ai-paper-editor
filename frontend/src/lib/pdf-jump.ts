/**
 * Between the PDF and the source, both ways. SyncTeX knows the text as it was compiled, and people go
 * on writing after that, so each line is looked up in the text of the other time.
 */

import { lineAfter } from "@/lib/line-diff";
import type { PdfPlace } from "@/lib/pdf-layout";
import type { ProjectFile } from "@/lib/project-store";
import { findInPdf, findInSource, loadSynctex } from "@/lib/synctex";
import {
  findClickedWord,
  type ClickedText,
  type SynctexWordHighlight,
} from "@/lib/synctex-highlight";

/** What the PDF on screen was made from, and its SyncTeX file. */
export type CompiledPaper = { synctex: string; files: ProjectFile[] };

/** A double click on a page, in points from its top left corner. */
export type PdfClick = { page: number; x: number; y: number; text: ClickedText | null };

export type SourceJump =
  | { file: string; line: number; word: SynctexWordHighlight | null }
  /** The text is from a file the project does not have: main.toc, main.bbl, a package. */
  | { outside: string };

const textOf = (files: ProjectFile[], path: string) =>
  files.find((file) => file.path === path)?.content;

/** Where the text that was clicked is written now. */
export async function sourceOfClick(
  compiled: CompiledPaper,
  current: ProjectFile[],
  { page, x, y, text }: PdfClick,
): Promise<SourceJump | null> {
  const found = findInSource(await loadSynctex(compiled.synctex), page, x, y);
  if (!found) return null;
  const { file } = found;
  const now = textOf(current, file);
  if (now === undefined) return { outside: file.split("/").pop() ?? file };
  const line = lineAfter(textOf(compiled.files, file) ?? now, now, found.line);
  const word = text && findClickedWord(now, line, text);
  return { file, line: word?.line ?? line, word };
}

/** Where a line of the source is printed: on the first page that has some of it. */
export async function placeOfLine(
  compiled: CompiledPaper,
  current: ProjectFile[],
  file: string,
  line: number,
): Promise<PdfPlace | null> {
  const before = textOf(compiled.files, file);
  const now = textOf(current, file);
  if (before === undefined || now === undefined) return null;
  const index = await loadSynctex(compiled.synctex);
  const boxes = findInPdf(index, file, lineAfter(now, before, line))?.boxes;
  if (!boxes?.length) return null;
  const { page } = boxes[0];
  return { page, rects: boxes.filter((box) => box.page === page) };
}
