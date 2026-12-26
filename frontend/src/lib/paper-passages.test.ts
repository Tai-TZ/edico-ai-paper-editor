import { describe, expect, it } from "vitest";

import { currentLine, type PaperPassage } from "@/lib/paper-passages";

const passage: PaperPassage = {
  n: 2,
  file: "main.tex",
  line: 3,
  section: "Methods",
  start: "We recruited 24 volunteers.",
  quote: "We recruited 24 volunteers.",
};

describe("currentLine", () => {
  it("follows the passage when lines were added above it", () => {
    const text =
      "\\section{Methods}\nNew line.\nAnother.\n  We recruited 24 volunteers. % why 24?\n";
    expect(currentLine(text, passage)).toBe(4);
  });

  it("takes the nearest place when the same words stand in several", () => {
    const same = "We recruited 24 volunteers.";
    expect(currentLine([same, "", "", same, "", "", "", same].join("\n"), passage)).toBe(4);
  });

  it("falls back to the old line, inside the file, when the words are gone", () => {
    expect(currentLine("a\nb\nc\nd", passage)).toBe(3);
    expect(currentLine("a", passage)).toBe(1);
  });
});
