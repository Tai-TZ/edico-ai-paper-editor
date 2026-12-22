import { describe, expect, it } from "vitest";

import { closestCommand } from "./latex-commands";

describe("closestCommand", () => {
  it.each([
    ["sectoin", "section"],
    ["incldegraphics", "includegraphics"],
    ["texbf", "textbf"],
  ])("%s → %s", (typo, meant) => expect(closestCommand(typo)).toBe(meant));

  it("does not guess for short or unrelated names", () => {
    expect(closestCommand("abc")).toBeNull();
    expect(closestCommand("mymacroname")).toBeNull();
    expect(closestCommand("")).toBeNull();
  });
});
