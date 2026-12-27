import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { addSpellingWord, removeSpellingWord, toggleSpelling } from "./preferences";

describe("spelling preferences", () => {
  const kept = new Map<string, string>();
  const words = () => JSON.parse(kept.get("edico-spelling-words") ?? "[]");

  beforeEach(() => {
    kept.clear();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => kept.set(key, value),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("is on until it is turned off, and stays that way", () => {
    expect(toggleSpelling()).toBe(false);
    expect(kept.get("edico-spelling")).toBe("off");
    expect(toggleSpelling()).toBe(true);
  });

  it("keeps each word once, in small letters, until it is removed", () => {
    addSpellingWord("Quorblax");
    addSpellingWord("fooness");
    addSpellingWord("quorblax");
    expect(words()).toEqual(["fooness", "quorblax"]);
    removeSpellingWord("fooness");
    expect(words()).toEqual(["quorblax"]);
  });

  it("starts anew when what was kept cannot be read", () => {
    kept.set("edico-spelling-words", "{not json");
    addSpellingWord("fooness");
    expect(words()).toEqual(["fooness"]);
  });
});
