import { describe, expect, it } from "vitest";

import { minimalEdit, transformPosition } from "./text-diff";

const apply = (text: string, edit: ReturnType<typeof minimalEdit>) =>
  edit ? text.slice(0, edit.index) + edit.insert + text.slice(edit.index + edit.deleteCount) : text;

describe("minimalEdit", () => {
  it("finds the changed span", () => {
    expect(minimalEdit("hello world", "hello brave world")).toEqual({
      index: 6,
      deleteCount: 0,
      insert: "brave ",
    });
    expect(minimalEdit("abcdef", "abef")).toEqual({ index: 2, deleteCount: 2, insert: "" });
    expect(minimalEdit("same", "same")).toBeNull();
  });

  it("round-trips Vietnamese, emoji and CRLF", () => {
    const cases: [string, string][] = [
      ["Tiếng Việt có dấu", "Tiếng Việt không dấu"],
      ["a😀b", "a😃b"],
      ["x😀", "x😀😀"],
      ["line1\r\nline2", "line1\r\nline 2\r\n"],
      ["", "new file"],
      ["gone", ""],
    ];
    for (const [prev, next] of cases) {
      expect(apply(prev, minimalEdit(prev, next))).toBe(next);
    }
    const emoji = minimalEdit("a😀b", "a😃b")!;
    expect(emoji.insert).toBe("😃"); // a whole code point, never half a surrogate pair
  });
});

describe("transformPosition", () => {
  it("moves a caret past remote inserts before it and keeps it at remote inserts after it", () => {
    expect(transformPosition(5, [{ insert: "abc" }])).toBe(8);
    expect(transformPosition(5, [{ retain: 7 }, { insert: "abc" }])).toBe(5);
    expect(transformPosition(5, [{ retain: 5 }, { insert: "x" }])).toBe(6);
    expect(transformPosition(5, [{ retain: 5 }, { insert: "x" }], "left")).toBe(5);
  });

  it("pulls a caret back over remote deletions", () => {
    expect(transformPosition(10, [{ retain: 2 }, { delete: 3 }])).toBe(7);
    expect(transformPosition(3, [{ retain: 2 }, { delete: 5 }])).toBe(2); // inside the deleted span
    expect(transformPosition(1, [{ retain: 2 }, { delete: 5 }])).toBe(1);
  });
});
