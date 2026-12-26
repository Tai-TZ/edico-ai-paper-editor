import { describe, expect, it } from "vitest";

import {
  PAGE_GAP,
  pageBoxes,
  pageInView,
  pagesToDraw,
  pointAt,
  scrollToShow,
  topOf,
} from "@/lib/pdf-layout";

const A4 = { width: 595, height: 842 };
const WIDE = { width: 842, height: 595 };
const forty = Array.from({ length: 40 }, () => A4);

describe("pageBoxes", () => {
  it("puts the pages one under the other, with the same gap at every zoom", () => {
    expect(pageBoxes([A4, WIDE, A4], 0.5, 2)).toEqual([
      { top: 0, width: 297.5, height: 421 },
      { top: 421 + PAGE_GAP, width: 421, height: 297.5 },
      { top: 421 + 297.5 + 2 * PAGE_GAP, width: 297.5, height: 421 },
    ]);
  });

  it("gives pages whole screen dots", () => {
    const [onLaptop] = pageBoxes([{ width: 595.28, height: 841.89 }], 0.7, 2);
    expect(onLaptop).toEqual({ top: 0, width: 416.5, height: 589 });
    const [onMonitor] = pageBoxes([{ width: 595.28, height: 841.89 }], 0.7, 1);
    expect(onMonitor).toEqual({ top: 0, width: 416, height: 589 });
  });
});

describe("pagesToDraw", () => {
  const boxes = pageBoxes(forty, 1, 1);

  it("takes the pages in view and those up to a view away", () => {
    const view = { top: boxes[19].top + 100, height: 700 };
    expect(pagesToDraw(boxes, view)).toEqual({ first: 19, last: 21 });
  });

  it("stops at both ends of the document", () => {
    expect(pagesToDraw(boxes, { top: -20, height: 700 })).toEqual({ first: 1, last: 2 });
    expect(pagesToDraw(boxes, { top: boxes[39].top + 160, height: 700 })).toEqual({
      first: 39,
      last: 40,
    });
  });

  it("takes more pages when they are small", () => {
    const small = pageBoxes(forty, 0.35, 1);
    const { first, last } = pagesToDraw(small, { top: small[19].top, height: 700 });
    expect(last - first + 1).toBe(7);
  });

  it("takes none while the panel is hidden", () => {
    const { first, last } = pagesToDraw(boxes, { top: 0, height: 0 });
    expect(last).toBeLessThan(first);
  });
});

describe("pageInView", () => {
  const boxes = pageBoxes(forty, 0.5, 1); // 421px pages, two of them fit in 900px

  it("names the page that fills most of the view", () => {
    expect(pageInView(boxes, { top: boxes[4].top + 300, height: 500 }, 1)).toBe(6);
  });

  it("keeps the page it was sent to while all of it is in view", () => {
    // The last page cannot reach the top of the view, where the one before it still is.
    const end = { top: boxes[39].top + 421 - 900, height: 900 };
    expect(pageInView(boxes, end, 40)).toBe(40);
    expect(pageInView(boxes, end, 39)).toBe(39);
  });

  it("does not mind a fraction of a pixel", () => {
    expect(pageInView(boxes, { top: boxes[4].top + 0.4, height: 900 }, 5)).toBe(5);
  });
});

describe("pointAt and topOf", () => {
  it("find the same line again at another zoom", () => {
    const before = pageBoxes(forty, 0.7, 2);
    const after = pageBoxes(forty, 1.5, 2);
    const line = before[20].top + 0.25 * before[20].height;
    const point = pointAt(before, line);
    expect(point.page).toBe(21);
    expect(topOf(after, point)).toBeCloseTo(after[20].top + 0.25 * after[20].height);
  });

  it("do not move anything when a compile gives pages of the same size", () => {
    const boxes = pageBoxes(forty, 0.7, 2);
    for (const top of [-20, 0, 600, 5000.5, 24_000]) {
      expect(topOf(pageBoxes(forty, 0.7, 2), pointAt(boxes, top))).toBeCloseTo(top);
    }
  });

  it("fall back to the last page when the document got shorter", () => {
    const boxes = pageBoxes(forty.slice(0, 3), 1, 1);
    expect(topOf(boxes, { page: 21, offset: 0.25 })).toBeCloseTo(boxes[2].top + 0.25 * 842);
  });
});

describe("scrollToShow", () => {
  it("leaves the view alone when the place is well inside it", () => {
    expect(scrollToShow(200, 12, 800)).toBe(0);
  });

  it("puts a place outside, or at the very edge, in the middle", () => {
    expect(scrollToShow(5000, 20, 800)).toBe(4610);
    expect(scrollToShow(-300, 20, 800)).toBe(-690);
    expect(scrollToShow(790, 20, 800)).toBe(400);
  });

  it("shows the start of what is longer than the view", () => {
    expect(scrollToShow(100, 900, 600)).toBe(36);
  });
});
