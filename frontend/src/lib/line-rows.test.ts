import { describe, expect, it, vi } from "vitest";

import {
  firstRowOf,
  lineOfRow,
  lineRows,
  nextRowCounts,
  rowsOf,
  toLines,
  toRows,
} from "./line-rows";

/** Four lines on 1, 3, 1 and 2 rows. */
const ROWS = lineRows([1, 3, 1, 2]);

describe("rows of wrapped lines", () => {
  it("start where the lines before them end", () => {
    expect([0, 1, 2, 3].map((line) => firstRowOf(ROWS, line))).toEqual([0, 1, 4, 5]);
    expect([0, 1, 2, 3].map((line) => rowsOf(ROWS, line))).toEqual([1, 3, 1, 2]);
  });

  it("belong to one line each", () => {
    expect([0, 1, 2, 3, 4, 5, 6].map((row) => lineOfRow(ROWS, row))).toEqual([0, 1, 1, 1, 2, 3, 3]);
  });

  it("end with the text", () => {
    expect(firstRowOf(ROWS, 9)).toBe(7);
    expect(rowsOf(ROWS, 9)).toBe(0);
    expect(lineOfRow(ROWS, 50)).toBe(3);
    expect(lineOfRow(ROWS, -2)).toBe(0);
  });

  it("are the lines themselves when nothing wraps", () => {
    expect(firstRowOf(null, 41)).toBe(41);
    expect(rowsOf(null, 41)).toBe(1);
    expect(lineOfRow(null, 41)).toBe(41);
    expect(lineOfRow(null, -1)).toBe(0);
  });
});

describe("a place in the text", () => {
  it("is found again from its distance in lines", () => {
    for (const rows of [ROWS, null]) {
      for (let distance = 0; distance < 7; distance += 0.25) {
        expect(toRows(rows, toLines(rows, distance))).toBeCloseTo(distance);
      }
    }
  });

  it("stays the same when the lines wrap at another width", () => {
    const halfway = toLines(ROWS, 2.5);
    expect(halfway).toBe(1.5);
    expect(toRows(lineRows([2, 6, 1, 4]), halfway)).toBe(5);
    expect(toRows(null, halfway)).toBe(1.5);
  });

  it("is not past the end of the text", () => {
    expect(toLines(ROWS, 12)).toBe(4);
    expect(toRows(ROWS, 12)).toBe(7);
  });
});

describe("nextRowCounts", () => {
  const before = { lines: ["a", "bb", "c", "d"], counts: [1, 2, 1, 1] };
  const measure = () => vi.fn((lines: readonly string[]) => lines.map((line) => line.length));

  it("measures only the lines that changed", () => {
    const asked = measure();
    expect(nextRowCounts(before, ["a", "bbb", "c", "d"], asked)).toEqual([1, 3, 1, 1]);
    expect(asked).toHaveBeenCalledExactlyOnceWith(["bbb"]);
  });

  it("moves the counts below lines that come and go", () => {
    expect(nextRowCounts(before, ["a", "bb", "xxx", "y", "c", "d"], measure())).toEqual([
      1, 2, 3, 1, 1, 1,
    ]);
    expect(nextRowCounts(before, ["a", "d"], measure())).toEqual([1, 1]);
  });

  it("keeps the same list while no line takes another row", () => {
    expect(nextRowCounts(before, ["a", "xy", "c", "d"], measure())).toBe(before.counts);
    const asked = measure();
    expect(nextRowCounts(before, [...before.lines], asked)).toBe(before.counts);
    expect(asked).not.toHaveBeenCalled();
  });

  it("measures everything the first time", () => {
    expect(nextRowCounts({ lines: [], counts: [] }, ["a", "bb"], measure())).toEqual([1, 2]);
  });
});
