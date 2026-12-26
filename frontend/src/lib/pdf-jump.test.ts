import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { placeOfLine, sourceOfClick, type CompiledPaper, type PdfClick } from "./pdf-jump";
import words from "./__fixtures__/columns.words.json";

const synctex = readFileSync(new URL("./__fixtures__/columns.synctex.gz", import.meta.url));

/** Its lines stand for those of the paper: only the numbers matter to SyncTeX. */
const source = Array.from({ length: 200 }, (_, i) => `alpha${i + 1} beta${i + 1}`).join("\n");
const files = [{ path: "main.tex", content: source }];
const compiled: CompiledPaper = { synctex: synctex.toString("base64"), files };

/** Two lines written above everything since the compile. */
const later = [{ path: "main.tex", content: `% a note\n% another\n${source}` }];

const word = words[3];
const click: PdfClick = { page: word.page, x: word.x, y: word.y, text: null };

describe("sourceOfClick", () => {
  it("opens the line that is printed there", async () => {
    expect(await sourceOfClick(compiled, files, click)).toEqual({
      file: "main.tex",
      line: word.line,
      word: null,
    });
  });

  it("finds it after lines were written above it", async () => {
    expect(await sourceOfClick(compiled, later, click)).toMatchObject({ line: word.line + 2 });
  });

  it("marks the word that was clicked", async () => {
    const text = { word: `beta${word.line}`, before: [`alpha${word.line}`], after: [] };
    const start = `alpha${word.line} `.length;

    expect(await sourceOfClick(compiled, later, { ...click, text })).toEqual({
      file: "main.tex",
      line: word.line + 2,
      word: { line: word.line + 2, start, end: start + text.word.length },
    });
  });

  it("names a file that is not in the project instead of opening another", async () => {
    const renamed = [{ path: "paper.tex", content: source }];
    expect(await sourceOfClick(compiled, renamed, click)).toEqual({ outside: "main.tex" });
  });

  it("has nothing for a page that is not there", async () => {
    expect(await sourceOfClick(compiled, files, { ...click, page: 99 })).toBeNull();
  });
});

describe("placeOfLine", () => {
  it("is where the line is printed, on one page", async () => {
    const place = await placeOfLine(compiled, files, "main.tex", word.line);

    expect(place?.page).toBe(word.page);
    expect(
      place?.rects.some(
        ({ x, y, width, height }) =>
          x <= word.x + 1 && word.x <= x + width + 1 && y <= word.y + 1 && word.y <= y + height + 1,
      ),
    ).toBe(true);
  });

  it("is the same place after lines were written above it", async () => {
    expect(await placeOfLine(compiled, later, "main.tex", word.line + 2)).toEqual(
      await placeOfLine(compiled, files, "main.tex", word.line),
    );
  });

  it("is nowhere for a file the PDF was not made from", async () => {
    const more = [...files, { path: "new.tex", content: "New." }];
    expect(await placeOfLine(compiled, more, "new.tex", 1)).toBeNull();
    expect(await placeOfLine(compiled, files, "gone.tex", 1)).toBeNull();
  });
});
