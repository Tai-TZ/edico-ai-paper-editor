import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";

import type { PdfPlace, PdfRect } from "@/lib/pdf-layout";

type TextContent = Awaited<ReturnType<PDFPageProxy["getTextContent"]>>;
type TextItem = Extract<TextContent["items"][number], { str: string }>;

/** A piece of text as the PDF sets it, in points from the top left corner of the page. */
type TextRun = {
  /** Which part of the page's text it is. */
  start: number;
  end: number;
  str: string;
  font: string;
  leftToRight: boolean;
  /** Its baseline: where it begins, which way it runs, and how far. */
  x: number;
  y: number;
  dx: number;
  dy: number;
  width: number;
  size: number;
};

/** What a page says, as one string, and where on the page it says it. */
export type PageText = { text: string; runs: TextRun[] };

/** One occurrence of a search: characters [start, end) of a page's text. */
export type PdfMatch = { page: number; text: PageText; start: number; end: number };

/** How much of the font size stands above and below the baseline. */
const ABOVE = 0.85;
const BELOW = 0.15;

/** Lower case, plain spaces; as long as `text`, so that offsets stay true. */
function fold(text: string): string {
  const lower = text.toLowerCase();
  return (lower.length === text.length ? lower : text).replace(/\s/g, " ");
}

function baselineOf(item: TextItem, [a, b, c, d, e, f]: number[]) {
  const [ax, ay, cx, cy, x, y]: number[] = item.transform;
  const dx = a * ax + c * ay;
  const dy = b * ax + d * ay;
  const length = Math.hypot(dx, dy) || 1;
  return {
    x: a * x + c * y + e,
    y: b * x + d * y + f,
    dx: dx / length,
    dy: dy / length,
    size: Math.hypot(cx, cy),
  };
}

/** `transform` is that of the page's viewport at 100 %. */
export function pageText({ items, styles }: TextContent, transform: number[]): PageText {
  let text = "";
  const runs: TextRun[] = [];
  for (const item of items) {
    if (!("str" in item)) continue;
    const start = text.length;
    text += fold(item.str);
    if (item.hasEOL) {
      // A word cut at the end of a line reads as one word.
      if (/^\p{L}[-\u00ad\u2010]$/u.test(text.slice(-2))) text = text.slice(0, -1);
      else if (!text.endsWith(" ")) text += " ";
    }
    if (!item.str.trim()) continue;
    runs.push({
      start,
      end: Math.min(start + item.str.length, text.length),
      str: item.str,
      font: styles[item.fontName]?.fontFamily ?? "serif",
      leftToRight: item.dir === "ltr",
      width: item.width,
      ...baselineOf(item, transform),
    });
  }
  return { text, runs };
}

const texts = new WeakMap<PDFPageProxy, Promise<PageText>>();

function readPageText(page: PDFPageProxy): Promise<PageText> {
  let text = texts.get(page);
  if (!text) {
    const { transform } = page.getViewport({ scale: 1 });
    text = page.getTextContent().then((content) => pageText(content, transform));
    texts.set(page, text);
  }
  return text;
}

/** Every place where the document (or just `onlyPage`) says `query`, whatever the line breaks. */
export async function searchPdf(
  pdf: PDFDocumentProxy,
  query: string,
  onlyPage?: number,
): Promise<PdfMatch[]> {
  const needle = fold(query.trim().replace(/\s+/g, " "));
  if (!needle) return [];
  const numbers = onlyPage
    ? [onlyPage]
    : Array.from({ length: pdf.numPages }, (_, index) => index + 1);
  const pages = await Promise.all(
    numbers.map(async (page) => ({ page, text: await readPageText(await pdf.getPage(page)) })),
  );
  const matches: PdfMatch[] = [];
  for (const { page, text } of pages) {
    let start = text.text.indexOf(needle);
    while (start >= 0) {
      const end = start + needle.length;
      matches.push({ page, text, start, end });
      start = text.text.indexOf(needle, end);
    }
  }
  return matches;
}

type WidthOf = (text: string, font: string) => number;

let context: CanvasRenderingContext2D | null = null;

/** Only proportions count: a PDF gives the width of a whole run, not of each of its letters. */
const measuredWidth: WidthOf = (text, font) => {
  context ??= document.createElement("canvas").getContext("2d");
  if (!context) return text.length;
  context.font = `100px ${font}`;
  return context.measureText(text).width;
};

function boxOf(run: TextRun, from: number, to: number, widthOf: WidthOf): PdfRect {
  const perUnit = run.width / (widthOf(run.str, run.font) || 1);
  const along = [from, to].map((at) => perUnit * widthOf(run.str.slice(0, at), run.font));
  const across = [run.size * ABOVE, -run.size * BELOW];
  // Up is a quarter turn to the left of the way the text runs; y grows downwards.
  const xs = along.flatMap((s) => across.map((h) => run.x + run.dx * s + run.dy * h));
  const ys = along.flatMap((s) => across.map((h) => run.y + run.dy * s - run.dx * h));
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/** Where a match stands on its page. */
export function matchPlace(
  { page, text, start, end }: PdfMatch,
  widthOf: WidthOf = measuredWidth,
): PdfPlace {
  const rects = text.runs
    .filter((run) => run.start < end && run.end > start)
    .map((run) =>
      run.leftToRight
        ? boxOf(run, Math.max(0, start - run.start), Math.min(run.end, end) - run.start, widthOf)
        : boxOf(run, 0, run.str.length, widthOf),
    );
  return { page, rects };
}
