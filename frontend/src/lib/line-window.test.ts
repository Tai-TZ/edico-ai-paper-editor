import { describe, expect, it } from "vitest";

import { linesToDraw } from "./line-window";

const LINE = 21.4375;

describe("linesToDraw", () => {
  it("covers every line in view, with lines to spare above and below", () => {
    const view = 680;
    for (let scrollTop = 0; scrollTop < 4500 * LINE; scrollTop += 137) {
      const { start, end } = linesToDraw(scrollTop, view, LINE);
      const first = Math.floor(scrollTop / LINE);
      const last = Math.ceil((scrollTop + view) / LINE);
      expect(start).toBeLessThanOrEqual(Math.max(0, first - 10));
      expect(end).toBeGreaterThanOrEqual(last + 10);
    }
  });

  it("draws about as many lines at the end of a thesis as at the start of a note", () => {
    const counts = [0, 100, 4000, 100_000].map((line) => {
      const { start, end } = linesToDraw(line * LINE, 680, LINE);
      return end - start;
    });
    expect(Math.max(...counts)).toBeLessThanOrEqual(120);
  });

  it("does not change while scrolling inside a block of lines", () => {
    const at = linesToDraw(1000 * LINE, 680, LINE);
    expect(linesToDraw(1000 * LINE + 40, 680, LINE)).toEqual(at);
  });

  it("starts at the first line when a touch screen scrolls past the top", () => {
    expect(linesToDraw(-90, 680, LINE)).toEqual(linesToDraw(0, 680, LINE));
    expect(linesToDraw(-90, 680, LINE).start).toBe(0);
  });

  it("draws little in an editor that has no height", () => {
    const { start, end } = linesToDraw(0, 0, LINE);
    expect(start).toBe(0);
    expect(end).toBeLessThanOrEqual(40);
  });
});
