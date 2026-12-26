import { describe, expect, it } from "vitest";
import type { PDFDocumentProxy } from "pdfjs-dist";

import { matchPlace, pageText, searchPdf } from "@/lib/pdf-text";

const A4_AT_100 = [1, 0, 0, -1, 0, 842];

type Line = { str: string; x?: number; y?: number; width?: number; hasEOL?: boolean };

/** What pdf.js returns for a page: 10pt text, 5pt for each character. */
const content = (...lines: Line[]) => ({
  lang: null,
  styles: { f1: { fontFamily: "serif", ascent: 0.7, descent: -0.2, vertical: false } },
  items: lines.map(({ str, x = 72, y = 742, width = str.length * 5, hasEOL = false }) => ({
    str,
    dir: "ltr",
    transform: [10, 0, 0, 10, x, y],
    width,
    height: 10,
    fontName: "f1",
    hasEOL,
  })),
});

const document = (...pages: ReturnType<typeof content>[]) =>
  ({
    numPages: pages.length,
    getPage: async (n: number) => ({
      getTextContent: async () => pages[n - 1],
      getViewport: () => ({ transform: A4_AT_100 }),
    }),
  }) as unknown as PDFDocumentProxy;

/** All characters equally wide, as in `content`. */
const evenly = (text: string) => text.length;

describe("pageText", () => {
  it("reads on over the end of a line, and joins a word cut there", () => {
    const { text } = pageText(
      content(
        { str: "Gradient", hasEOL: true },
        { str: "descent is an optimi-", hasEOL: true },
        { str: "sation " },
        { str: "Method" },
      ),
      A4_AT_100,
    );
    expect(text).toBe("gradient descent is an optimisation method");
  });
});

describe("searchPdf", () => {
  it("finds every occurrence, on every page, in any case", async () => {
    const pdf = document(
      content({ str: "Loss and loss" }),
      content({ str: "none here" }),
      content({ str: "a LOSS" }),
    );
    const matches = await searchPdf(pdf, " loss ");
    expect(matches.map(({ page, start }) => [page, start])).toEqual([
      [1, 0],
      [1, 9],
      [3, 2],
    ]);
  });

  it("looks on one page only when asked to", async () => {
    const pdf = document(content({ str: "loss" }), content({ str: "loss" }));
    expect((await searchPdf(pdf, "loss", 2)).map(({ page }) => page)).toEqual([2]);
  });

  it("finds nothing for an empty query", async () => {
    expect(await searchPdf(document(content({ str: "a  b" })), "  ")).toEqual([]);
  });
});

describe("matchPlace", () => {
  it("boxes the words found, from the top left corner of the page", async () => {
    const pdf = document(content({ str: "the learning rate" }));
    const [match] = await searchPdf(pdf, "learning");
    expect(matchPlace(match, evenly)).toEqual({
      page: 1,
      rects: [{ x: 72 + 4 * 5, y: 842 - 742 - 8.5, width: 8 * 5, height: 10 }],
    });
  });

  it("gives a passage one box for each line it covers", async () => {
    const pdf = document(
      content(
        { str: "we use gradient", y: 742, hasEOL: true },
        { str: "descent here", y: 730, hasEOL: true },
      ),
    );
    const [match] = await searchPdf(pdf, "gradient   descent");
    expect(matchPlace(match, evenly).rects).toEqual([
      { x: 72 + 7 * 5, y: 91.5, width: 8 * 5, height: 10 },
      { x: 72, y: 103.5, width: 7 * 5, height: 10 },
    ]);
  });

  it("follows text that runs up the page, as in a sideways table", async () => {
    const upwards = content({ str: "wide", width: 20 });
    upwards.items[0].transform = [0, 10, -10, 0, 300, 400];
    const [match] = await searchPdf(document(upwards), "wide");
    const [rect] = matchPlace(match, evenly).rects;
    expect(rect.x).toBeCloseTo(300 - 8.5);
    expect(rect.y).toBeCloseTo(842 - 400 - 20);
    expect(rect.width).toBeCloseTo(10);
    expect(rect.height).toBeCloseTo(20);
  });
});
