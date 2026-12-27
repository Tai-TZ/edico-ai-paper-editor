import { describe, expect, it } from "vitest";

import { lineRows } from "./line-rows";
import { linesToDraw } from "./line-window";

const LINE = 21.4375;
const UNWRAPPED = { rowHeight: LINE, rows: null };

describe("linesToDraw", () => {
  it("covers every line in view, with lines to spare above and below", () => {
    const view = 680;
    for (let scrollTop = 0; scrollTop < 4500 * LINE; scrollTop += 137) {
      const { start, end } = linesToDraw(scrollTop, view, UNWRAPPED);
      const first = Math.floor(scrollTop / LINE);
      const last = Math.ceil((scrollTop + view) / LINE);
      expect(start).toBeLessThanOrEqual(Math.max(0, first - 10));
      expect(end).toBeGreaterThanOrEqual(last + 10);
    }
  });

  it("draws about as many lines at the end of a thesis as at the start of a note", () => {
    const counts = [0, 100, 4000, 100_000].map((line) => {
      const { start, end } = linesToDraw(line * LINE, 680, UNWRAPPED);
      return end - start;
    });
    expect(Math.max(...counts)).toBeLessThanOrEqual(120);
  });

  it("does not change while scrolling inside a block of lines", () => {
    const at = linesToDraw(1000 * LINE, 680, UNWRAPPED);
    expect(linesToDraw(1000 * LINE + 40, 680, UNWRAPPED)).toEqual(at);
  });

  it("starts at the first line when a touch screen scrolls past the top", () => {
    expect(linesToDraw(-90, 680, UNWRAPPED)).toEqual(linesToDraw(0, 680, UNWRAPPED));
    expect(linesToDraw(-90, 680, UNWRAPPED).start).toBe(0);
  });

  it("draws little in an editor that has no height", () => {
    const { start, end } = linesToDraw(0, 0, UNWRAPPED);
    expect(start).toBe(0);
    expect(end).toBeLessThanOrEqual(40);
  });

  it("draws the same rows when lines wrap, however many lines they are", () => {
    // A thesis: paragraphs on one line of 12 rows each, with an empty line after them.
    const rows = lineRows(Array.from({ length: 3000 }, (_, line) => (line % 2 ? 1 : 12)));
    const wrapped = { rowHeight: LINE, rows };
    for (let scrollTop = 0; scrollTop < 19_000 * LINE; scrollTop += 5_137) {
      const { start, end } = linesToDraw(scrollTop, 680, wrapped);
      const drawn = { from: rows![start], to: rows![Math.min(end, 3000)] };
      expect(drawn.from).toBeLessThanOrEqual(scrollTop / LINE);
      expect(drawn.to).toBeGreaterThanOrEqual(Math.min(19_500, (scrollTop + 680) / LINE));
      expect(drawn.to - drawn.from).toBeLessThanOrEqual(130);
    }
  });
});
