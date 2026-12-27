import { describe, expect, it } from "vitest";

import { diffFile, diffLines, lineAfter, offsetAfter } from "./line-diff";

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

  it("finds the changes of a Replace all in a paper of thousands of lines", () => {
    const lines = Array.from({ length: 6000 }, (_, i) => (i % 4 ? `line ${i} on heat` : ""));
    const before = lines.join("\n");
    const after = lines
      .map((line, i) => (i % 9 ? line : line.replace("heat", "warmth")))
      .join("\n");
    const started = performance.now();
    const diff = diffLines(before, after);
    expect(performance.now() - started).toBeLessThan(1000);
    const changed = lines.filter((line, i) => line && i % 9 === 0).length;
    expect(diff.filter((line) => line.kind === "del")).toHaveLength(changed);
    expect(diff.filter((line) => line.kind === "ins")).toHaveLength(changed);
    for (const [side, no] of [
      [before, "oldNo"],
      [after, "newNo"],
    ] as const) {
      const kept = diff.filter((line) => line[no]);
      expect(kept.map((line) => line.text).join("\n")).toBe(side);
      expect(kept.every((line, i) => line[no] === i + 1)).toBe(true);
    }
  });

  it("shows texts of thousands of lines with nothing in common one after the other", () => {
    const lines = (word: string) => Array.from({ length: 2500 }, (_, i) => `${word} ${i}`);
    const kinds = diffLines(lines("old").join("\n"), lines("new").join("\n")).map(
      ({ kind }) => kind,
    );
    expect(kinds.lastIndexOf("del")).toBe(2499);
    expect(kinds.indexOf("ins")).toBe(2500);
    expect(kinds).toHaveLength(5000);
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

describe("lineAfter", () => {
  const before = ["one", "two", "three", "four", "five"].join("\n");
  const move = (after: string[], line: number) => lineAfter(before, after.join("\n"), line);

  it("follows a line past what was written or taken out above it", () => {
    expect(lineAfter(before, before, 4)).toBe(4);
    expect(move(["zero", "one", "two", "three", "four", "five"], 4)).toBe(5);
    expect(move(["one", "four", "five"], 4)).toBe(2);
    expect(move(["one", "two", "new", "three", "four", "five"], 2)).toBe(2);
  });

  it("gives the line that came instead of a changed one", () => {
    expect(move(["one", "two", "3", "four", "five"], 3)).toBe(3);
    expect(move(["one", "2", "3", "4", "five"], 4)).toBe(4);
    expect(move(["one", "two", "three", "four", "5"], 5)).toBe(5);
  });

  it("stays among the lines around one that is gone", () => {
    expect(move(["one", "2", "five"], 4)).toBe(2);
    expect(move(["one", "five"], 3)).toBe(1);
    expect(move(["two", "three", "four", "five"], 1)).toBe(1);
    expect(move(["one", "two"], 5)).toBe(2);
    expect(move([], 3)).toBe(1);
  });
});

describe("offsetAfter", () => {
  /** Where the caret `|` of `before` is in `after`, drawn the same way. */
  const move = (before: string, after: string) => {
    const [left = "", right = ""] = before.split("|");
    const at = offsetAfter(left + right, after, left.length);
    return `${after.slice(0, at)}|${after.slice(at)}`;
  };

  it("keeps the place between the changes of a Replace all", () => {
    expect(move("the cat\nnot| here\na cat\n", "the bird\nnot here\na bird\n")).toBe(
      "the bird\nnot| here\na bird\n",
    );
    expect(move("cat\nmy cat and| more\ncat", "bird\nmy bird and more\nbird")).toBe(
      "bird\nmy bird and| more\nbird",
    );
  });

  it("stays on a line with changes on both sides", () => {
    expect(move("cat\ncat or| cat\ncat", "bird\nbird or bird\nbird")).toBe(
      "bird\nbird or| bird\nbird",
    );
    expect(move("a cat, a cat, a d|og, a cat", "a bird, a bird, a dog, a bird")).toBe(
      "a bird, a bird, a d|og, a bird",
    );
    expect(move("cats\ncats or ca|ts\ncats", "a\na or a\na")).toBe("a\na or a|\na");
  });

  it("follows a single change like the text around it", () => {
    expect(move("one two| three", "one 2 three")).toBe("one 2| three");
    expect(move("one| three", "one, two three")).toBe("one, two| three");
    expect(move("one two thr|ee", "two three")).toBe("two thr|ee");
    expect(move("o|ne two", "one 2")).toBe("o|ne 2");
  });

  it("finds the line again when lines were added above it", () => {
    expect(move("a\nkeep| me\nz", "a1\na2\nkeep me\nz1")).toBe("a1\na2\nkeep| me\nz1");
  });
});
