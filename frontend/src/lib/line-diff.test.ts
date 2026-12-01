import { describe, expect, it } from "vitest";

import { diffFile, diffLines } from "./line-diff";

describe("diffLines", () => {
  it("marks changed lines and keeps line numbers on both sides", () => {
    const lines = diffLines("a\nb\nc\nd\n", "a\nB\nc\nd\ne\n");
    expect(lines.map((l) => `${l.kind}:${l.text}`)).toEqual([
      "same:a",
      "del:b",
      "ins:B",
      "same:c",
      "same:d",
      "ins:e",
    ]);
    expect(lines.find((l) => l.text === "e")?.newNo).toBe(5);
    expect(lines.find((l) => l.text === "d")).toMatchObject({ oldNo: 4, newNo: 4 });
  });

  it("handles empty sides and Windows line endings", () => {
    expect(diffLines("", "x\r\ny").map((l) => l.kind)).toEqual(["ins", "ins"]);
    expect(diffLines("x\ny", "").map((l) => l.kind)).toEqual(["del", "del"]);
    expect(diffLines("same\r\n", "same\n")).toEqual([
      { kind: "same", text: "same", oldNo: 1, newNo: 1 },
    ]);
  });

  it("shifts line numbers after an insertion", () => {
    const tail = diffLines("a\nz\n", "a\nb\nc\nz\n").at(-1);
    expect(tail).toEqual({ kind: "same", text: "z", oldNo: 2, newNo: 4 });
  });
});

describe("diffFile", () => {
  it("groups changes into hunks with context and counts lines", () => {
    const before = Array.from({ length: 30 }, (_, i) => `line ${i + 1}`).join("\n");
    const after = before.replace("line 3", "line three").replace("line 28", "line twenty-eight");
    const diff = diffFile(before, after, 2);
    expect(diff.added).toBe(2);
    expect(diff.removed).toBe(2);
    expect(diff.hunks).toHaveLength(2);
    expect(diff.hunks[0]!.lines[0]!.text).toBe("line 1");
  });

  it("finds no hunks when nothing changed", () => {
    expect(diffFile("a\nb", "a\nb").hunks).toEqual([]);
  });
});
