/** Size of a page at 100 %, in points. */
export type PageSize = { width: number; height: number };

/** A page as laid out, in px; `top` counts from the top of the first page. */
export type PageBox = { top: number; width: number; height: number };

/** The part of the pages on screen, in the same px. */
export type PageView = { top: number; height: number };

/** Page numbers, both included. */
export type PageRange = { first: number; last: number };

/** A line of the document: how far down a page it is, from 0 at the top to 1 at the bottom. */
export type PagePoint = { page: number; offset: number };

/** A box on a page, in points from the page's top left corner at 100 %. */
export type PdfRect = { x: number; y: number; width: number; height: number };

/** A place in the document: a word, or a passage with a box for each printed line it covers. */
export type PdfPlace = { page: number; rects: PdfRect[] };

/** Space between two pages, in px at every zoom. */
export const PAGE_GAP = 40;

export const NO_PAGES: PageRange = { first: 1, last: 0 };

/**
 * The pages one under the other. Their sides are a whole number of screen dots (`pixelRatio` of them
 * to a px), as many as their canvas has: a canvas stretched by half a dot is a blurred page.
 */
export function pageBoxes(sizes: PageSize[], scale: number, pixelRatio: number): PageBox[] {
  const toDots = (points: number) => Math.floor(points * scale * pixelRatio) / pixelRatio;
  let top = 0;
  return sizes.map((size) => {
    const box = { top, width: toDots(size.width), height: toDots(size.height) };
    top += box.height + PAGE_GAP;
    return box;
  });
}

/** The pages worth drawing: those in view, and those up to one view away so they are ready. */
export function pagesToDraw(boxes: PageBox[], view: PageView): PageRange {
  if (!view.height) return NO_PAGES; // hidden
  const from = view.top - view.height;
  const to = view.top + 2 * view.height;
  return {
    first: boxes.filter((box) => box.top + box.height <= from).length + 1,
    last: boxes.filter((box) => box.top < to).length,
  };
}

/**
 * The page to name in "3 / 40": the one that fills most of the view. `current` stays while all of
 * it is in view: when several pages fit, the last one never gets to the top.
 */
export function pageInView(boxes: PageBox[], view: PageView, current: number): number {
  const shown = (box: PageBox) =>
    Math.min(box.top + box.height, view.top + view.height) - Math.max(box.top, view.top);
  const now = boxes[current - 1];
  if (now && shown(now) > now.height - 1) return current;
  let best = 0;
  boxes.forEach((box, index) => {
    if (shown(box) > shown(boxes[best])) best = index;
  });
  return best + 1;
}

/** The line of the document at `top`. */
export function pointAt(boxes: PageBox[], top: number): PagePoint {
  const above = boxes.filter((box) => box.top + box.height <= top).length;
  const page = Math.min(above + 1, boxes.length);
  const box = boxes[page - 1];
  return { page, offset: (top - box.top) / box.height };
}

/** Where that line is now, after another zoom or another compile. */
export function topOf(boxes: PageBox[], point: PagePoint): number {
  const box = boxes[Math.min(point.page, boxes.length) - 1];
  return box.top + point.offset * box.height;
}

const EDGE_PX = 64;

/**
 * How far to scroll so that what starts at `start` (from the edge of the view) and is `length` long
 * stands in the middle of a view of `size`, or shows its start when it is too long for that. Not at
 * all when it is already well inside.
 */
export function scrollToShow(start: number, length: number, size: number): number {
  if (start >= EDGE_PX && start + length <= size - EDGE_PX) return 0;
  return Math.min(start + length / 2 - size / 2, start - EDGE_PX);
}
