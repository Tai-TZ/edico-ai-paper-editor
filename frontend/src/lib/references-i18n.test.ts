import { describe, expect, it } from "vitest";

import { referencesCopy } from "./references-i18n";

describe("referencesCopy", () => {
  it("has non-empty copy in both locales and translates the Vietnamese one", () => {
    const en = referencesCopy("en");
    const vi = referencesCopy("vi");
    for (const copy of [en, vi]) {
      for (const [key, value] of Object.entries(copy)) {
        const text = typeof value === "function" ? value("x") : value;
        if (typeof text === "string") expect(text.trim(), key).not.toBe("");
      }
    }
    expect(vi.format).not.toBe(en.format);
    expect(vi.missingKeys("a, b")).toContain("a, b");
  });
});
